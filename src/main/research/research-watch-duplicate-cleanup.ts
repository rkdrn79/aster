import type {
  ResearchRunWatchDocument,
  ResearchWatch
} from '../../shared/research/research-run-watch'
import { researchWatchRequestKey } from './research-watch-dedupe'

function createdMs(watch: ResearchWatch): number {
  return Date.parse(watch.createdAt)
}

/**
 * Builds before reuse let a chat watch one job (or Run) for the same conditions two or three
 * times, so one end woke it as often. Among active watches with the same owner, thing and
 * conditions, the oldest stays and the rest are cancelled, saying which one they duplicated.
 * Ended watches are history and stay as they are. Idempotent: a second run finds no pair.
 */
export function cancelDuplicateActiveWatches(
  document: ResearchRunWatchDocument,
  now: Date
): { document: ResearchRunWatchDocument; cancelled: number } {
  const oldest = new Map<string, ResearchWatch>()
  const duplicateOf = new Map<string, string>()
  const active = document.watches
    .filter((watch) => watch.state === 'active')
    .toSorted((a, b) => createdMs(a) - createdMs(b) || a.id.localeCompare(b.id))
  for (const watch of active) {
    const key = researchWatchRequestKey(watch)
    if (!key) {
      continue
    }
    const kept = oldest.get(key)
    if (kept) {
      duplicateOf.set(watch.id, kept.id)
    } else {
      oldest.set(key, watch)
    }
  }
  if (!duplicateOf.size) {
    return { document, cancelled: 0 }
  }
  const endedAt = now.toISOString()
  return {
    document: {
      ...document,
      watches: document.watches.map((watch): ResearchWatch => {
        const kept = duplicateOf.get(watch.id)
        return kept
          ? { ...watch, state: 'cancelled', endedAt, cancelledReason: `duplicate of ${kept}` }
          : watch
      })
    },
    cancelled: duplicateOf.size
  }
}
