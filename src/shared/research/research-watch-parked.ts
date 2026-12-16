import type { ResearchWatchParkedAction } from './research-inbox'
import {
  isResearchJobWatch,
  type ResearchWatch,
  type ResearchWatchEvent
} from './research-run-watch'

// A wake-up whose chat's tab was closed waits for the person instead of failing: they reopen that
// chat, or let another chat take over. Shared so the host's inbox and the desktop's chat card
// group the same events into the same one notice per closed chat.

/** How long a parked wake-up waits for the person before it becomes history (`expired`). */
export const RESEARCH_WATCH_PARKED_LIFE_MS = 7 * 24 * 60 * 60_000

/** The `delivery.detail` of a wake-up parked because its chat's tab was closed. */
export const RESEARCH_WATCH_PARKED_DETAIL =
  "the owner chat's tab is closed; kept until you reopen it or another chat takes over"

/** What builds before parking recorded for the same thing, as a final failure. */
export const RESEARCH_WATCH_CLOSED_OWNER_LEGACY_DETAIL = 'the owner chat was closed'

type ParkedEvent = Pick<ResearchWatchEvent, 'firedAt'> & {
  delivery: Pick<ResearchWatchEvent['delivery'], 'state' | 'parked'>
}

/** One watch as the grouping reads it, from a stored watch or a listed summary. */
export type ResearchParkedWatchInput = {
  id: string
  kind: 'job' | 'run'
  /** What it watches, wherever it runs: two watches of one job count once. */
  target: string
  /** The chat it wakes; null for a terminal owner or none. */
  ownerSessionId: string | null
  sweepId: string | null
  fired: readonly ParkedEvent[]
}

/** The wake-ups parked for one closed chat. */
export type ResearchParkedWatchGroup = {
  owner: string
  watchIds: string[]
  /** Distinct watched jobs and Runs with a parked wake-up. */
  jobs: number
  runs: number
  sweepIds: string[]
  /** `<watch id>@<fired at>` of every parked event, sorted: what a decision binds to. */
  events: string[]
  /** When the newest of them was parked, ISO 8601. */
  at: string
}

/** The project a watch belongs to: its Run's project, or its job's WorkDir (null when unknown). */
export function researchWatchProjectPath(watch: ResearchWatch): string | null {
  return isResearchJobWatch(watch) ? watch.job.workDir : watch.run.projectPath
}

/** A stored watch as the grouping reads it. */
export function researchParkedWatchInput(watch: ResearchWatch): ResearchParkedWatchInput {
  const job = isResearchJobWatch(watch)
  return {
    id: watch.id,
    kind: job ? 'job' : 'run',
    target: job
      ? `${watch.job.targetId ?? ''}:${watch.job.jobId}`
      : `${watch.run.targetId ?? ''}:${watch.run.projectPath}:${watch.run.experiment}/${watch.run.runId}`,
    ownerSessionId: watch.owner?.agentSessionId ?? null,
    sweepId: watch.sweep?.id ?? null,
    fired: watch.fired
  }
}

export function isParkedResearchWatchEvent(event: ParkedEvent): boolean {
  return event.delivery.state === 'parked'
}

/** When an event was parked; its fire time for one parked before the field existed. */
export function researchWatchParkedAt(event: ParkedEvent): string {
  return event.delivery.parked?.at ?? event.firedAt
}

/** Whether a parked event's life ran out: it becomes history (`expired`) at the next pass. */
export function researchWatchParkedLifeOver(event: ParkedEvent, nowMs: number): boolean {
  return (
    isParkedResearchWatchEvent(event) &&
    Date.parse(researchWatchParkedAt(event)) + RESEARCH_WATCH_PARKED_LIFE_MS < nowMs
  )
}

/** A parked event the person was not told of yet, or whose life ran out, needs a pass. */
export function researchWatchParkedNeedsPass(event: ParkedEvent, nowMs: number): boolean {
  return (
    isParkedResearchWatchEvent(event) &&
    (!event.delivery.parked?.notifiedAt || researchWatchParkedLifeOver(event, nowMs))
  )
}

/** One group per closed chat, newest first; chats with nothing parked are left out. */
export function groupResearchParkedWatches(
  watches: readonly ResearchParkedWatchInput[]
): ResearchParkedWatchGroup[] {
  const byOwner = new Map<string, ResearchParkedWatchGroup>()
  const counted = new Set<string>()
  for (const watch of watches) {
    const parked = watch.fired.filter(isParkedResearchWatchEvent)
    if (!watch.ownerSessionId || !parked.length) {
      continue
    }
    const group = byOwner.get(watch.ownerSessionId) ?? {
      owner: watch.ownerSessionId,
      watchIds: [],
      jobs: 0,
      runs: 0,
      sweepIds: [],
      events: [],
      at: ''
    }
    group.watchIds.push(watch.id)
    // Why distinct targets: an agent that watched one job twice still waited on one job.
    const key = `${watch.ownerSessionId}\0${watch.kind}\0${watch.target}`
    if (!counted.has(key)) {
      counted.add(key)
      group[watch.kind === 'job' ? 'jobs' : 'runs'] += 1
    }
    if (watch.sweepId && !group.sweepIds.includes(watch.sweepId)) {
      group.sweepIds.push(watch.sweepId)
    }
    for (const event of parked) {
      group.events.push(`${watch.id}@${event.firedAt}`)
      const at = researchWatchParkedAt(event)
      group.at = at > group.at ? at : group.at
    }
    byOwner.set(watch.ownerSessionId, group)
  }
  return [...byOwner.values()]
    .map((group) => ({ ...group, events: group.events.toSorted() }))
    .toSorted((a, b) => b.at.localeCompare(a.at) || a.owner.localeCompare(b.owner))
}

/** What a decision on a closed chat's parked wake-ups binds to: its inbox item hashes this. */
export function researchParkedGroupRecord(group: ResearchParkedWatchGroup): {
  owner: string
  events: string[]
} {
  return { owner: group.owner, events: group.events }
}

/** Why `researchRun.watchParked` did nothing: no results wait any more, the closed chat is gone
 *  from its host (only a takeover helps), or no other chat was named to take over. */
export const RESEARCH_WATCH_PARKED_REFUSALS = ['nothing-waiting', 'chat-gone', 'no-target'] as const
export type ResearchWatchParkedRefusal = (typeof RESEARCH_WATCH_PARKED_REFUSALS)[number]

/** `researchRun.watchParked`'s answer. A changed item and a caller who is not the person throw. */
export type ResearchWatchParkedDecision =
  | {
      ok: true
      action: ResearchWatchParkedAction
      /** Parked wake-ups sent, as one message to the chat. */
      released: number
      /** Watches that now wake the chat that took over (takeover only). */
      moved: number
      /** The chat that gets them. */
      sessionId: string
    }
  | { ok: false; reason: ResearchWatchParkedRefusal; message: string }
