/**
 * The server-update scheduler's contract and the words it logs: what it asks of the desktop, the
 * results it reads back, and how long a waiting host waits before the next look.
 */
import {
  describeAgentsWorking,
  type ServerAutoUpdateHostStatus,
  type ServerAutoUpdateMode,
  type ServerAutoUpdateSlackBridge,
  type ServerAutoUpdateWait
} from '../../../shared/server-auto-update'
import { onlyWatchesWait, type ServerChatActivity } from './server-chat-activity'

export type ServerAutoUpdateHost = {
  environmentId: string
  sshTargetId: string
  hostLabel: string
  mode: ServerAutoUpdateMode
  modeSource: 'global' | 'host'
}

export type ServerVersionCheck =
  /** Not connected now: nothing is compared, and the host's next connect checks again. */
  | { state: 'offline' }
  | { state: 'due'; activeVersion: string | null; bundledVersion: string | null }
  /** `sameCode`: another build than this app's, but the same server code, so nothing to update. */
  | {
      state: 'current'
      activeVersion: string | null
      bundledVersion: string | null
      sameCode?: true
    }
  /** The host's own reason not to take this build now (see `planManagedOrcadAutoUpdate`). */
  | {
      state: 'held'
      activeVersion: string | null
      bundledVersion: string | null
      why: HeldWhy
    }

/** What one look at the host's versions puts on its status line. */
export function versionStatusPatch(
  versions: Exclude<ServerVersionCheck, { state: 'offline' }>
): Partial<ServerAutoUpdateHostStatus> {
  const { activeVersion, bundledVersion } = versions
  // Why nothing for a held build: whether it counts as available depends on why it is held.
  return versions.state === 'held'
    ? { activeVersion, bundledVersion }
    : {
        activeVersion,
        bundledVersion,
        updateAvailable: versions.state === 'due',
        sameServerCode: versions.state === 'current' && versions.sameCode === true
      }
}

/** A landed update leaves the host on this app's own build. */
export const LANDED_UPDATE: Pick<ServerAutoUpdateHostStatus, 'updateAvailable' | 'sameServerCode'> =
  { updateAvailable: false, sameServerCode: false }

export type HeldWhy = 'host-newer' | 'rolled-back' | 'failed-before' | 'migrating' | 'no-template'

/** How a host's own reason not to take this build reads on its status line. */
export function heldVersionStatus(
  why: HeldWhy,
  failure: string | undefined
): { phase: 'up-to-date' } | { phase: 'failed'; failure: string } | { wait: ServerAutoUpdateWait } {
  switch (why) {
    case 'host-newer':
    case 'no-template':
      return { phase: 'up-to-date' }
    case 'failed-before':
      return { phase: 'failed', failure: failure ?? 'The last update to this version failed.' }
    case 'rolled-back':
      return { wait: { reason: 'other', detail: ROLLED_BACK_DETAIL } }
    case 'migrating':
      return { wait: { reason: 'other', detail: MIGRATING_DETAIL } }
  }
}

/** What the scheduler learns from the activation's last look at the host, just before the stop. */
export type ServerUpdateHold = {
  /** Set when chats started after the first check; the incumbent keeps serving. */
  refusedAgents?: number
  /** With `refusedAgents`: chats that ended their turn but wait on background work. */
  refusedWaiting?: number
  /** Chats the stop may have cut, to continue afterwards. */
  mayCut: string[]
  /** Chats whose live shells or subagents the stop ends, to tell afterwards. */
  background?: string[]
  slackBridge?: ServerAutoUpdateSlackBridge
}

/** One landed update's chats to pick up: cut replies are continued, and a chat whose background
 *  work the stop ended is told once (`update` names the update, so a retry never tells it twice). */
export type ServerUpdateCutChats = {
  mayCut: string[]
  background: string[]
  update: ServerUpdateIdentity
}

/** `id` is unique per landed update; `at` (ms epoch) is when that update began. */
export type ServerUpdateIdentity = { id: string; at: number }

export type ScheduledServerUpdate =
  | { outcome: 'updated'; activeVersion: string; previousVersion: string | null }
  | { outcome: 'current'; activeVersion: string | null; sameCode?: true }
  | { outcome: 'waiting'; wait: ServerAutoUpdateWait }
  | { outcome: 'failed'; reason: string }

export type ServerAutoUpdateSchedulerDeps = {
  now: () => Date
  setTimer: (run: () => void, ms: number) => () => void
  hosts: () => ServerAutoUpdateHost[]
  versions: (environmentId: string) => Promise<ServerVersionCheck>
  chats: (environmentId: string) => Promise<ServerChatActivity | null>
  /**
   * Runs the update. `hold` is asked under the host fence right before the stop; `refuse`
   * reports whether working chats should keep the old server running.
   */
  update: (
    environmentId: string,
    request: {
      intent: 'auto' | 'now'
      onUpdating: () => void
      hold: (refuseIfBusy: boolean) => Promise<ServerUpdateHold>
    }
  ) => Promise<ScheduledServerUpdate & { hold?: ServerUpdateHold }>
  /** Picks the cut chats up on the new server; answers how many were continued or told. */
  resume: (
    environmentId: string,
    chats: ServerUpdateCutChats
  ) => Promise<{ continued: number; told: number }>
  publish: (statuses: ServerAutoUpdateHostStatus[]) => void
  trace: (event: string, attributes: Record<string, unknown>) => void
}

/** Short enough that a finished reply is followed soon, long enough not to load the host. */
export const AGENTS_RECHECK_MS = 60_000
export const UNREACHABLE_RECHECK_MS = 3 * 60_000
export const OTHER_RECHECK_MS = 10 * 60_000
/** Lets a connect finish and the transport settle before the host is probed. */
export const CONNECT_SETTLE_MS = 5_000
/** How long chats that wait only on research watches hold an update. A watch is saved on the host
 *  and checks again under the new server, so the hold only lets a watch due soon fire first; a
 *  SLURM job watched for days must not keep the host on the old build for days. */
export const WATCH_ONLY_HOLD_MAX_MS = 60 * 60_000

const ROLLED_BACK_DETAIL =
  'this server was rolled back from this version; use Update now to try it again'
const MIGRATING_DETAIL = 'a move into this server is still running'

export function recheckDelay(wait: ServerAutoUpdateWait): number {
  switch (wait.reason) {
    case 'agents-working':
      return AGENTS_RECHECK_MS
    case 'unreachable':
      return UNREACHABLE_RECHECK_MS
    case 'terminals':
    case 'ask':
    case 'other':
      return OTHER_RECHECK_MS
  }
}

export function waitText(wait: ServerAutoUpdateWait, hostLabel: string): string {
  switch (wait.reason) {
    case 'agents-working':
      return describeAgentsWorking(wait.agents, hostLabel, wait.waiting)
    case 'ask':
      return 'waiting for Update now'
    case 'terminals':
    case 'unreachable':
    case 'other':
      return wait.detail
  }
}

/** Whether a host's chats keep an automatic update waiting: a reply in progress, or a chat waiting
 *  on background work, except chats waiting only on research watches past their hold. The answer
 *  carries forward since when the hold has been watches only. */
export function chatsHoldUpdate(
  chats: ServerChatActivity,
  watchesOnlySince: number | null,
  now: number
): { holds: boolean; watchesOnlySince: number | null } {
  if (!onlyWatchesWait(chats)) {
    return { holds: chats.busy.length > 0 || chats.waiting.length > 0, watchesOnlySince: null }
  }
  const since = watchesOnlySince ?? now
  return { holds: now - since < WATCH_ONLY_HOLD_MAX_MS, watchesOnlySince: since }
}

export function agentsWorkingWait(chats: ServerChatActivity): ServerAutoUpdateWait {
  const waiting = chats.waiting.length
  return {
    reason: 'agents-working',
    agents: chats.busy.length,
    ...(waiting > 0 ? { waiting } : {})
  }
}

/** The activation's last look at the chats right before the stop: a refusal that keeps the old
 *  server, or the chats the stop may cut. Unreadable chats are refused as zero agents. */
export function updateHoldFor(chats: ServerChatActivity | null, refuse: boolean): ServerUpdateHold {
  const busy = chats?.busy.map((chat) => chat.sessionId) ?? []
  if (refuse) {
    const waiting = chats?.waiting.length ?? 0
    return {
      refusedAgents: busy.length,
      ...(waiting > 0 ? { refusedWaiting: waiting } : {}),
      mayCut: []
    }
  }
  const background = chats?.background ?? []
  return {
    mayCut: [...busy, ...(chats?.recent ?? [])],
    ...(background.length > 0 ? { background } : {})
  }
}

/** Picks a landed update's cut chats up on the new server; answers how many it continued or told. */
export async function resumeLandedUpdate(
  deps: Pick<ServerAutoUpdateSchedulerDeps, 'resume' | 'trace'>,
  host: Pick<ServerAutoUpdateHost, 'environmentId' | 'hostLabel'>,
  hold: ServerUpdateHold,
  landed: { previousVersion: string | null; activeVersion: string; startedAt: Date }
): Promise<number> {
  const background = hold.background ?? []
  if (hold.mayCut.length === 0 && background.length === 0) {
    return 0
  }
  const at = landed.startedAt.getTime()
  const update = {
    id: `${host.environmentId}:${landed.previousVersion ?? ''}>${landed.activeVersion}@${at}`,
    at
  }
  try {
    const { continued, told } = await deps.resume(host.environmentId, {
      mayCut: hold.mayCut,
      background,
      update
    })
    deps.trace('server.autoUpdate.chatsContinued', {
      host: host.hostLabel,
      candidates: hold.mayCut.length,
      continued,
      backgroundCandidates: background.length,
      toldBackgroundStopped: told
    })
    return continued + told
  } catch (error) {
    console.warn('[server-auto-update] Could not continue chats after the update:', error)
    return 0
  }
}
