import type { ResearchWatch, ResearchWatchEvent } from './research-run-watch'

/** The command that wakes the agent for events Aster held, for messages and `watch list`. */
export const RESEARCH_WATCH_CATCH_UP_DETAIL =
  'fired while Aster was not running; it waits for you to wake the agent'

/**
 * Where a new event's delivery starts. `catchUp`: this pass came after downtime, so what it
 * finds is held for the person instead of waking the agent on its own.
 */
export function initialResearchWatchDelivery(
  watch: Pick<ResearchWatch, 'notify' | 'owner' | 'sweep'>,
  options: { catchUp?: boolean } = {}
): ResearchWatchEvent['delivery'] {
  const base = { attempts: 0, lastAttemptAt: null, deliveredAt: null }
  if (watch.notify !== 'self' || watch.owner === null) {
    return {
      ...base,
      state: 'no-owner',
      detail: 'no owner agent to wake (desktop notification only)'
    }
  }
  if (watch.sweep) {
    return {
      ...base,
      state: 'in-sweep',
      detail: `collected for sweep ${watch.sweep.id}; one wake-up when it fires`
    }
  }
  if (options.catchUp) {
    return { ...base, state: 'held', detail: RESEARCH_WATCH_CATCH_UP_DETAIL }
  }
  return { ...base, state: 'pending', detail: null }
}
