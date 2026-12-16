import type { z } from 'zod'
import type { ResearchRunWatchSummary } from '../../shared/research/research-run-agent-status'
import { formatResearchRunName } from '../../shared/research/research-run-reference'
import {
  isResearchJobWatch,
  type ResearchWatch,
  type ResearchWatchOwner
} from '../../shared/research/research-run-watch'
import type { ResearchRunWatchParams } from '../../shared/rpc-contract/research-run-params'
import { updateResearchRunWatches } from './research-run-watch-store'
import {
  forgetResearchWatchCaches,
  researchWatchLastCheckedAt,
  runResearchRunWatchPass
} from './research-run-watch-service'
import {
  findActiveDuplicateSweep,
  findActiveDuplicateWatch,
  plainExitWatchesCoveredBySweep
} from './research-watch-dedupe'
import { researchWatchOwnerChatName } from './research-watch-owner-chat'

const MAX_ACTIVE_WATCHES = 200

function ownerLabel(owner: ResearchWatchOwner | null): string | null {
  if (!owner) {
    return null
  }
  if (owner.agentSessionId) {
    return `chat ${owner.agentSessionId}`
  }
  return owner.terminalHandle
    ? `terminal ${owner.terminalHandle}`
    : owner.paneKey
      ? `pane ${owner.paneKey}`
      : null
}

function watchTarget(
  watch: ResearchWatch
): Pick<ResearchRunWatchSummary, 'kind' | 'run' | 'job' | 'targetId' | 'host' | 'projectPath'> {
  if (isResearchJobWatch(watch)) {
    const { job } = watch
    return {
      kind: 'job',
      run: `job ${job.jobId}`,
      job: { jobId: job.jobId, name: job.name, state: watch.jobState, stdoutPath: job.stdoutPath },
      targetId: job.targetId,
      host: job.hostLabel ?? job.targetId ?? 'local',
      projectPath: job.workDir ?? ''
    }
  }
  return {
    kind: 'run',
    run: formatResearchRunName(watch.run),
    job: null,
    targetId: watch.run.targetId,
    host: watch.run.hostLabel ?? (watch.run.targetId ? watch.run.targetId : 'local'),
    projectPath: watch.run.projectPath
  }
}

export function summarizeResearchRunWatch(watch: ResearchWatch): ResearchRunWatchSummary {
  return {
    id: watch.id,
    ...watchTarget(watch),
    conditions: watch.conditions,
    notify: watch.notify,
    owner: ownerLabel(watch.owner),
    ownerName: watch.owner?.agentSessionId
      ? researchWatchOwnerChatName(watch.owner.agentSessionId)
      : null,
    message: watch.message,
    state: watch.state,
    cancelledReason: watch.cancelledReason ?? null,
    sweep: watch.sweep
      ? { id: watch.sweep.id, until: watch.sweep.until, size: watch.sweep.size }
      : null,
    createdAt: watch.createdAt,
    endedAt: watch.endedAt,
    lastCheckedAt: researchWatchLastCheckedAt(watch.id),
    lastError: watch.lastError,
    fired: watch.fired.map(({ condition, implicit, firedAt, evidence, delivery }) => ({
      condition,
      implicit,
      firedAt,
      evidence,
      delivery
    }))
  }
}

export function researchWatchOwnerFrom(
  params: z.infer<typeof ResearchRunWatchParams>
): ResearchWatchOwner | null {
  const owner: ResearchWatchOwner = {
    terminalHandle: params.owner?.terminalHandle ?? null,
    paneKey: params.owner?.paneKey ?? null,
    agentSessionId: params.owner?.agentSessionId ?? null
  }
  return owner.terminalHandle || owner.paneKey || owner.agentSessionId ? owner : null
}

/** What a create request stands for once saved. */
export type SavedResearchWatches = {
  /** The new watches, or (`reused`) the ones the same chat already had for the same request. */
  watches: ResearchWatch[]
  reused: boolean
  /** Plain end-only watches of the same chat that a new sweep over their jobs replaced. */
  replaced: string[]
}

function reusedOrNew(
  existing: readonly ResearchWatch[],
  added: readonly ResearchWatch[]
): { reused: ResearchWatch[] | null; covered: ResearchWatch[] } {
  if (added.length === 1 && !added[0].sweep) {
    const duplicate = findActiveDuplicateWatch(existing, added[0])
    return { reused: duplicate ? [duplicate] : null, covered: [] }
  }
  const sweep = findActiveDuplicateSweep(existing, added)
  return { reused: sweep, covered: sweep ? [] : plainExitWatchesCoveredBySweep(existing, added) }
}

/**
 * Appends new watches (a sweep's members together) and checks them right away. The same chat
 * asking again for the same thing gets the watch (or sweep) it has; a sweep replaces that chat's
 * plain end-only watches on its jobs, so one end never wakes it twice.
 */
export async function saveNewResearchWatches(
  added: readonly ResearchWatch[]
): Promise<SavedResearchWatches> {
  let saved: SavedResearchWatches = { watches: [...added], reused: false, replaced: [] }
  await updateResearchRunWatches((document) => {
    const { reused, covered } = reusedOrNew(document.watches, added)
    if (reused) {
      saved = { watches: reused, reused: true, replaced: [] }
      return document
    }
    const replaced = new Set(covered.map((watch) => watch.id))
    const active = document.watches.filter(
      (entry) => entry.state === 'active' && !replaced.has(entry.id)
    ).length
    if (active + added.length > MAX_ACTIVE_WATCHES) {
      throw new Error(
        `There are already ${active} active watches and the limit is ${MAX_ACTIVE_WATCHES}. Cancel some first.`
      )
    }
    const endedAt = new Date().toISOString()
    saved = { watches: [...added], reused: false, replaced: [...replaced] }
    return {
      ...document,
      watches: [
        ...document.watches.map((watch): ResearchWatch =>
          replaced.has(watch.id) ? { ...watch, state: 'cancelled', endedAt } : watch
        ),
        ...added
      ]
    }
  })
  saved.replaced.forEach(forgetResearchWatchCaches)
  if (!saved.reused) {
    void runResearchRunWatchPass()
  }
  return saved
}

export async function saveNewResearchWatch(
  watch: ResearchWatch
): Promise<{ watch: ResearchWatch; reused: boolean }> {
  const saved = await saveNewResearchWatches([watch])
  return { watch: saved.watches[0], reused: saved.reused }
}

export function researchWatchOwnerWarnings(
  notify: 'self' | 'none',
  owner: ResearchWatchOwner | null
): string[] {
  return notify === 'self' && !owner
    ? [
        'This shell has no Aster terminal or chat identity, so no agent will be woken; a desktop notification is still sent.'
      ]
    : []
}

/** `--server` as gpu submit takes it: an SSH host on the desktop, or this server inside orcad. */
