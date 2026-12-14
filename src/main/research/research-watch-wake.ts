/** `research watch wake`: releasing what Aster held while it was away. */

import type { ResearchWatch } from '../../shared/research/research-run-watch'
import { withDelivery } from './research-watch-batch-pass'

/** Which held events a wake releases: all, or those of one watch or sweep (by id). */
export type ResearchWatchWakeSelector = { all: true } | { id: string }

/**
 * Held events become pending again and go out at once, as one wake-up per chat, whatever the
 * batch window or the hourly limit says: the person asked.
 */
export function releaseHeldResearchWatchEvents(
  watches: readonly ResearchWatch[],
  selector: ResearchWatchWakeSelector
): { watches: ResearchWatch[]; released: number } {
  let released = 0
  const next = watches.map((watch) => {
    const chosen = 'all' in selector || watch.id === selector.id || watch.sweep?.id === selector.id
    if (!chosen || !watch.fired.some((event) => event.delivery.state === 'held')) {
      return watch
    }
    return {
      ...watch,
      fired: watch.fired.map((event) => {
        if (event.delivery.state !== 'held') {
          return event
        }
        released += 1
        return withDelivery(event, {
          state: 'pending',
          detail: 'woken by you',
          waitingFor: null,
          released: true
        })
      })
    }
  })
  return { watches: next, released }
}
