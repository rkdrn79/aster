/** One pass over every watch's events, and what the batching steps share. */

import { CLI_NAME } from '../../shared/product-brand'
import type {
  ResearchWatch,
  ResearchWatchEvent,
  ResearchWatchOwner,
  ResearchWatchSweep
} from '../../shared/research/research-run-watch'
import type { ResearchSweepEvaluation } from '../../shared/research/research-watch-sweep'
import {
  RESEARCH_WATCH_BATCH_LIMITS,
  type ResearchWatchWakeMode
} from '../../shared/research/research-watch-wake-mode'
import {
  notifyResearchWatchEvent,
  researchWatchNoticeTag,
  researchWatchTitle,
  type ResearchWatchRuntime
} from './research-run-watch-delivery'
import { notifyDeliveryProblems } from './research-watch-event-delivery'

export const HOUR_MS = 60 * 60_000
/** Past this many events in one pass, the person gets one notification instead of one each. */
export const NOTIFY_EACH_UP_TO = 3
export const WAIT_DETAIL = {
  window: 'batching: events for this chat go out together in a few minutes',
  rate: 'wake-up limit for this chat reached; this goes out in its next wake-up'
} as const

export type ResearchWatchBatchOptions = {
  mode: ResearchWatchWakeMode
  /** This pass came after downtime: what it found is held for the person. */
  catchUp?: boolean
  limits?: Partial<typeof RESEARCH_WATCH_BATCH_LIMITS>
}

export type ResearchWatchBatchResult = {
  watches: ResearchWatch[]
  /** Sweep members closed with their sweep; the service drops their caches. */
  cancelledIds: string[]
}

export function researchWatchOwnerKey(owner: ResearchWatchOwner): string {
  if (owner.agentSessionId) {
    return `chat:${owner.agentSessionId}`
  }
  return owner.paneKey ? `pane:${owner.paneKey}` : `terminal:${owner.terminalHandle ?? ''}`
}

export type SweepGroup = {
  sweep: ResearchWatchSweep
  members: ResearchWatch[]
  evaluation: ResearchSweepEvaluation
  because: NonNullable<ResearchSweepEvaluation['because']>
}

export type EventRef = { watchId: string; index: number }

export class BatchPass {
  readonly byId: Map<string, ResearchWatch>
  readonly cancelledIds: string[] = []
  private readonly touched = new Set<string>()
  private readonly firedBefore = new Map<string, readonly ResearchWatchEvent[]>()
  readonly at: string
  readonly nowMs: number
  readonly limits: typeof RESEARCH_WATCH_BATCH_LIMITS

  constructor(
    readonly runtime: ResearchWatchRuntime | null,
    watches: readonly ResearchWatch[],
    readonly now: Date,
    readonly options: ResearchWatchBatchOptions
  ) {
    this.byId = new Map(watches.map((watch) => [watch.id, watch]))
    this.at = now.toISOString()
    this.nowMs = now.getTime()
    this.limits = { ...RESEARCH_WATCH_BATCH_LIMITS, ...options.limits }
  }

  event(ref: EventRef): ResearchWatchEvent {
    return this.byId.get(ref.watchId)!.fired[ref.index]
  }

  /** Replaces events of one watch; remembers what it held before this pass touched it. */
  patch(
    watchId: string,
    change: (event: ResearchWatchEvent, index: number) => ResearchWatchEvent
  ): void {
    const watch = this.byId.get(watchId)
    if (!watch) {
      return
    }
    if (!this.firedBefore.has(watchId)) {
      this.firedBefore.set(watchId, watch.fired)
    }
    this.touched.add(watchId)
    this.byId.set(watchId, { ...watch, fired: watch.fired.map(change) })
  }

  patchWhere(
    watchId: string,
    matches: (event: ResearchWatchEvent) => boolean,
    change: (event: ResearchWatchEvent) => ResearchWatchEvent
  ): void {
    this.patch(watchId, (event) => (matches(event) ? change(event) : event))
  }

  setWatch(next: ResearchWatch): void {
    this.byId.set(next.id, next)
  }

  /** A watch another path already reported on: this pass reports nothing more for it. */
  settle(next: ResearchWatch): void {
    this.byId.set(next.id, next)
    this.touched.delete(next.id)
    this.firedBefore.delete(next.id)
  }

  /** Reports delivery trouble for the watches this pass tried: a failure, a day, half an hour. */
  async reportProblems(): Promise<void> {
    if (!this.runtime) {
      return
    }
    for (const watchId of this.touched) {
      const watch = this.byId.get(watchId)
      const before = this.firedBefore.get(watchId)
      if (watch && before) {
        const fired = await notifyDeliveryProblems(this.runtime, watch, before, new Set(), {
          at: this.at,
          ms: this.nowMs
        })
        this.byId.set(watchId, { ...watch, fired })
      }
    }
  }
}

/** A wake-up the person sent on purpose (a closed chat's Reopen or Takeover), still to go out. */
export function isPersonReleasedEvent(event: ResearchWatchEvent): boolean {
  return event.delivery.state === 'pending' && event.delivery.personReleased === true
}

export function withDelivery(
  event: ResearchWatchEvent,
  delivery: Partial<ResearchWatchEvent['delivery']>
): ResearchWatchEvent {
  return { ...event, delivery: { ...event.delivery, ...delivery } }
}

/** Desktop notifications: each event as it fires, one summary past a few, none for a sweep's members. */
export async function notifyNewEvents(pass: BatchPass): Promise<void> {
  const fresh: { watch: ResearchWatch; event: ResearchWatchEvent }[] = []
  for (const watch of pass.byId.values()) {
    for (const event of watch.fired) {
      if (!event.notifiedAt) {
        fresh.push({ watch, event })
      }
    }
  }
  // Why no runtime means no mark: a notification nobody could send is still owed.
  if (!fresh.length || !pass.runtime) {
    return
  }
  const loud = fresh.filter(({ event }) => event.delivery.state !== 'in-sweep')
  const held = loud.filter(({ event }) => event.delivery.state === 'held')
  const each = loud.filter(({ event }) => event.delivery.state !== 'held')
  if (held[0]) {
    await notifyResearchWatchEvent(
      pass.runtime,
      'Watch events held while Aster was away',
      `${held.length} ended while Aster was not running. The agent has not been woken: ${CLI_NAME} research watch wake --all`,
      researchWatchNoticeTag(held[0].watch, 'watch-failure')
    )
  }
  if (each.length <= NOTIFY_EACH_UP_TO) {
    for (const { watch, event } of each) {
      await notifyResearchWatchEvent(
        pass.runtime,
        researchWatchTitle(watch, event),
        event.evidence,
        researchWatchNoticeTag(watch, 'watch')
      )
    }
  } else if (each[0]) {
    const titles = each
      .slice(0, NOTIFY_EACH_UP_TO)
      .map(({ watch, event }) => researchWatchTitle(watch, event))
    await notifyResearchWatchEvent(
      pass.runtime,
      `${each.length} watch events`,
      `${titles.join('; ')}; +${each.length - NOTIFY_EACH_UP_TO} more`,
      researchWatchNoticeTag(each[0].watch, 'watch')
    )
  }
  for (const watch of new Set(fresh.map((entry) => entry.watch.id))) {
    pass.patchWhere(
      watch,
      (event) => !event.notifiedAt,
      (event) => ({ ...event, notifiedAt: pass.at })
    )
  }
}

export async function notifySweep(pass: BatchPass, title: string, body: string): Promise<void> {
  if (pass.runtime) {
    await notifyResearchWatchEvent(pass.runtime, title, body, {
      kind: 'watch',
      project: null,
      worktreeId: null
    })
  }
}

export type OwnerGroup = {
  key: string
  owner: ResearchWatchOwner
  /** Pending events of plain watches, by watch. */
  refs: EventRef[]
  sweeps: SweepGroup[]
}

export function ownerGroup(
  groups: Map<string, OwnerGroup>,
  owner: ResearchWatchOwner | null
): OwnerGroup | null {
  if (!owner) {
    return null
  }
  const key = researchWatchOwnerKey(owner)
  const found = groups.get(key) ?? { key, owner, refs: [], sweeps: [] }
  groups.set(key, found)
  return found
}
