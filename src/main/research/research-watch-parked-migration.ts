import type {
  ResearchRunWatchDocument,
  ResearchWatchEvent
} from '../../shared/research/research-run-watch'
import {
  RESEARCH_WATCH_CLOSED_OWNER_LEGACY_DETAIL,
  RESEARCH_WATCH_PARKED_DETAIL
} from '../../shared/research/research-watch-parked'

/** Older than this, a result the chat never got is history rather than news. */
export const RESEARCH_WATCH_PARK_RECOVERY_MS = 3 * 24 * 60 * 60_000

function recoverable(event: ResearchWatchEvent, nowMs: number): boolean {
  return (
    event.delivery.state === 'failed' &&
    event.delivery.detail === RESEARCH_WATCH_CLOSED_OWNER_LEGACY_DETAIL &&
    nowMs - Date.parse(event.firedAt) <= RESEARCH_WATCH_PARK_RECOVERY_MS
  )
}

/**
 * Builds before parking failed a chat wake-up for good when the chat's tab was closed. Those of the
 * last three days are parked instead, so the person sees one item per closed chat and can still
 * send them. Idempotent: a parked event is not `failed`, so a second run changes nothing.
 */
export function parkClosedOwnerWatchFailures(
  document: ResearchRunWatchDocument,
  now: Date
): { document: ResearchRunWatchDocument; parked: number } {
  const nowMs = now.getTime()
  const at = now.toISOString()
  let parked = 0
  const watches = document.watches.map((watch) => {
    if (!watch.owner?.agentSessionId || !watch.fired.some((event) => recoverable(event, nowMs))) {
      return watch
    }
    return {
      ...watch,
      fired: watch.fired.map((event): ResearchWatchEvent => {
        if (!recoverable(event, nowMs)) {
          return event
        }
        parked += 1
        return {
          ...event,
          delivery: {
            ...event.delivery,
            state: 'parked',
            detail: RESEARCH_WATCH_PARKED_DETAIL,
            parked: { reason: 'owner-closed', at, notifiedAt: null }
          }
        }
      })
    }
  })
  return { document: parked ? { ...document, watches } : document, parked }
}
