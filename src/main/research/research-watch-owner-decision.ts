/**
 * The person's answer to wake-ups parked for a closed chat (`researchRun.watchParked`, person
 * only): reopen that chat the way their own reopen does and send there, or let the chat they are
 * in take over its parked results and its still-running watches in this project.
 */

import type { z } from 'zod'
import type {
  ResearchWatch,
  ResearchWatchEvent,
  ResearchWatchHandover,
  ResearchWatchOwner
} from '../../shared/research/research-run-watch'
import {
  groupResearchParkedWatches,
  isParkedResearchWatchEvent,
  type ResearchWatchParkedDecision,
  type ResearchWatchParkedRefusal,
  researchParkedGroupRecord,
  researchParkedWatchInput,
  researchWatchProjectPath,
  type ResearchParkedWatchGroup
} from '../../shared/research/research-watch-parked'
import type { ResearchRunWatchParkedParams } from '../../shared/rpc-contract/research-run-params'
import { isDescendantOrEqual } from '../ipc/filesystem-path-containment'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-registry'
import type { StructuredAgentId } from '../../shared/agent-session-provider-handle'
import { resolveLineageRunningSession } from '../runtime/orchestration/structured-session-lineage'
import type { RpcCallerIdentity } from '../runtime/rpc/rpc-caller-identity'
import {
  researchContentHash,
  ResearchRecordChangedError
} from './attention/research-decision-binding'
import { researchGraphProject } from './graph/research-graph-api'
import { requireResearchPerson } from './research-person-caller'
import { resolveResearchProjectRoot } from './research-project-files'
import { readResearchRunWatches } from './research-run-watch-store'
import { editResearchWatchesInNextPass } from './research-run-watch-service'
import { withDelivery } from './research-watch-batch-pass'
import {
  researchWatchOwnerChatExists,
  researchWatchOwnerDisplayName,
  researchWatchOwnerLastMessage
} from './research-watch-owner-chat'

/** What the decision uses of the runtime: the project's roots, and the person's own reopen. */
export type ResearchWatchParkedRuntime = Parameters<typeof resolveResearchProjectRoot>[0] &
  Parameters<typeof researchGraphProject>[0] & {
    publishStructuredAgentSessionTab(input: {
      workspaceId: string
      sessionId: string
      agent: StructuredAgentId
      activate: boolean
    }): Promise<void>
    ensureStructuredAgentSessionHost(): Promise<unknown>
  }

const OUTSTANDING = new Set(['parked', 'pending', 'in-sweep', 'held'])

type Selection = { owner: string; inProject: (watch: ResearchWatch) => boolean }

function ownedHere(watch: ResearchWatch, selection: Selection): boolean {
  return watch.owner?.agentSessionId === selection.owner && selection.inProject(watch)
}

function released(event: ResearchWatchEvent, detail: string): ResearchWatchEvent {
  return isParkedResearchWatchEvent(event)
    ? withDelivery(event, {
        state: 'pending',
        detail,
        waitingFor: null,
        released: true,
        personReleased: true,
        parked: null
      })
    : event
}

/** Reopen: the closed chat's parked wake-ups in this project go out at once. */
export function releaseParkedResearchWatches(
  watches: readonly ResearchWatch[],
  selection: Selection
): { watches: ResearchWatch[]; count: number } {
  let count = 0
  const next = watches.map((watch) => {
    const parked = ownedHere(watch, selection) ? watch.fired.filter(isParkedResearchWatchEvent) : []
    if (!parked.length) {
      return watch
    }
    count += parked.length
    return {
      ...watch,
      fired: watch.fired.map((event) => released(event, 'sent after you reopened the chat'))
    }
  })
  return { watches: next, count }
}

/**
 * Takeover: every watch of the closed chat in this project that still has something to say
 * (running, collected for a sweep, parked, waiting) wakes `to` from now on, with every member of
 * its sweeps so a sweep keeps one owner. Parked wake-ups go out at once, and one of them carries
 * the handover line so the new agent hears what the old one promised, first and once.
 */
export function takeOverResearchWatches(
  watches: readonly ResearchWatch[],
  selection: Selection & { to: string; handover: ResearchWatchHandover }
): { watches: ResearchWatch[]; moved: number; released: number } {
  const outstanding = (watch: ResearchWatch): boolean =>
    ownedHere(watch, selection) &&
    (watch.state === 'active' || watch.fired.some((event) => OUTSTANDING.has(event.delivery.state)))
  const sweeps = new Set(
    watches.flatMap((watch) => (outstanding(watch) && watch.sweep ? [watch.sweep.id] : []))
  )
  const moves = (watch: ResearchWatch): boolean =>
    outstanding(watch) ||
    (ownedHere(watch, selection) && watch.sweep !== undefined && sweeps.has(watch.sweep.id))
  const owner: ResearchWatchOwner = {
    terminalHandle: null,
    paneKey: null,
    agentSessionId: selection.to
  }
  let moved = 0
  let releasedCount = 0
  let handed = false
  const next = watches.map((watch) => {
    if (!moves(watch)) {
      return watch
    }
    moved += 1
    const parked = watch.fired.filter(isParkedResearchWatchEvent).length
    releasedCount += parked
    const carries = parked > 0 && !handed
    handed ||= carries
    return {
      ...watch,
      owner,
      ...(carries ? { handover: selection.handover } : {}),
      fired: watch.fired.map((event) => released(event, 'taken over by another chat'))
    }
  })
  return { watches: next, moved, released: releasedCount }
}

/** The project roots a watch must sit under to belong to this workspace, as the inbox reads them. */
async function projectFilter(
  runtime: ResearchWatchParkedRuntime,
  worktree: string
): Promise<(watch: ResearchWatch) => boolean> {
  const root = await resolveResearchProjectRoot(runtime, worktree)
  const project = await researchGraphProject(runtime, { worktree })
  const roots = [root.path, project]
  return (watch) => {
    const path = researchWatchProjectPath(watch)
    return path !== null && roots.some((entry) => isDescendantOrEqual(path, entry))
  }
}

function parkedGroup(
  watches: readonly ResearchWatch[],
  selection: Selection
): ResearchParkedWatchGroup | null {
  const here = watches.filter(selection.inProject).map(researchParkedWatchInput)
  return groupResearchParkedWatches(here).find((group) => group.owner === selection.owner) ?? null
}

function refused(
  reason: ResearchWatchParkedRefusal,
  message: string
): Extract<ResearchWatchParkedDecision, { ok: false }> {
  return { ok: false, reason, message }
}

/** The person's own reopen of the chat; null when this host no longer has it. */
async function reopenOwnerChat(
  runtime: ResearchWatchParkedRuntime,
  owner: string
): Promise<string | null> {
  if (!getStructuredAgentSessionHost()) {
    await runtime.ensureStructuredAgentSessionHost()
  }
  const host = getStructuredAgentSessionHost()
  const running = resolveLineageRunningSession(host?.deps.store ?? null, owner)
  if (!host || running.kind === 'unverifiable') {
    return null
  }
  let revealed: Awaited<ReturnType<typeof host.revealSession>>
  try {
    revealed = await host.revealSession(running.sessionId)
  } catch {
    return null
  }
  // The person's own reopen (`agentSession.reveal`): the tab is published and marked visible.
  await runtime.publishStructuredAgentSessionTab({
    workspaceId: revealed.workspaceId,
    sessionId: revealed.sessionId,
    agent: revealed.agent,
    activate: true
  })
  return revealed.sessionId
}

async function handoverFrom(
  owner: string,
  personsName: string | undefined
): Promise<ResearchWatchHandover> {
  return {
    fromSessionId: owner,
    fromChat: researchWatchOwnerDisplayName(owner, personsName),
    lastMessage: await researchWatchOwnerLastMessage(owner),
    at: new Date().toISOString()
  }
}

/**
 * `researchRun.watchParked`. The person's: it reopens a chat they closed or moves a chat's
 * watches, so this host's own CLI (where agents run) and a caller with no identity are refused.
 */
export async function decideParkedResearchWatches(
  caller: RpcCallerIdentity | undefined,
  runtime: ResearchWatchParkedRuntime,
  params: z.infer<typeof ResearchRunWatchParkedParams>
): Promise<ResearchWatchParkedDecision> {
  requireResearchPerson(caller)
  const owner = params.owner.trim()
  const selection: Selection = { owner, inProject: await projectFilter(runtime, params.worktree) }
  const group = parkedGroup((await readResearchRunWatches()).watches, selection)
  if (!group) {
    return refused('nothing-waiting', 'Nothing is waiting for that chat any more.')
  }
  if (
    params.expectedHash !== undefined &&
    researchContentHash(researchParkedGroupRecord(group)) !== params.expectedHash
  ) {
    throw new ResearchRecordChangedError('These results')
  }
  if (params.action === 'reopen') {
    const sessionId = await reopenOwnerChat(runtime, owner)
    if (!sessionId) {
      return refused(
        'chat-gone',
        'That chat is no longer on this host. Let another chat take over instead.'
      )
    }
    const count = await editResearchWatchesInNextPass((watches) =>
      releaseParkedResearchWatches(watches, selection)
    )
    return { ok: true, action: 'reopen', released: count, moved: 0, sessionId }
  }
  const to = params.to?.trim()
  if (
    !to ||
    to === owner ||
    (getStructuredAgentSessionHost() && !researchWatchOwnerChatExists(to))
  ) {
    return refused('no-target', 'Name the chat that takes over: another chat of this project.')
  }
  const handover = await handoverFrom(owner, params.ownerName)
  let result = { moved: 0, released: 0 }
  await editResearchWatchesInNextPass((watches) => {
    const taken = takeOverResearchWatches(watches, { ...selection, to, handover })
    result = { moved: taken.moved, released: taken.released }
    return { watches: taken.watches, count: taken.moved }
  })
  return { ok: true, action: 'takeover', ...result, sessionId: to }
}
