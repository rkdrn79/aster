// How a research page follows files an agent rewrites: one pass at a time, never while the window
// is hidden, and slower when the files live on a server or a pass comes back slowly. Every pass of
// these polls is a burst of remote reads, so two at once (or one per focus event) is what fills a
// busy server's call queue until a chat send can no longer get in.

import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'

/** The shortest gap between passes over files on a server. */
const RESEARCH_REMOTE_POLL_FLOOR_MS = 10_000
/** A pass that took this long waits this many times as long before the next one. */
const SLOW_PASS_FACTOR = 2
/** However slow a pass was, the next one waits no longer than this. */
const MAX_SLOW_PASS_WAIT_MS = 60_000

/** The poll interval for files on this host: as asked here, at least the floor on a server. */
export function researchPollInterval(hostId: string, localMs: number): number {
  return hostId === LOCAL_EXECUTION_HOST_ID
    ? localMs
    : Math.max(localMs, RESEARCH_REMOTE_POLL_FLOOR_MS)
}

/**
 * Runs `pass` every `intervalMs` and when the window regains focus, skipping a tick while the last
 * pass still runs, while the window is hidden, and for twice as long as the last pass took. Returns
 * the stop function for an effect's cleanup.
 */
export function startResearchPacedPoll(
  pass: () => Promise<unknown>,
  intervalMs: number,
  options: { immediately?: boolean } = {}
): () => void {
  let running = false
  let stopped = false
  let readyAt = 0
  const tick = (): void => {
    if (stopped || running || document.visibilityState === 'hidden' || Date.now() < readyAt) {
      return
    }
    running = true
    const startedAt = Date.now()
    void pass()
      .catch(() => undefined)
      .finally(() => {
        running = false
        const took = Date.now() - startedAt
        readyAt = Date.now() + Math.min(MAX_SLOW_PASS_WAIT_MS, took * SLOW_PASS_FACTOR)
      })
  }
  const timer = window.setInterval(tick, intervalMs)
  window.addEventListener('focus', tick)
  if (options.immediately) {
    tick()
  }
  return () => {
    stopped = true
    window.clearInterval(timer)
    window.removeEventListener('focus', tick)
  }
}
