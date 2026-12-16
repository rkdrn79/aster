/**
 * Changes to existing watches that the next watch pass makes before it delivers (release held
 * events, hand a closed chat's watches to another), so an edit never races the pass's own save.
 */

import type { ResearchWatch } from '../../shared/research/research-run-watch'

/** A change to existing watches; `count` is what it changed, for the caller. */
export type ResearchWatchPassEdit = (watches: readonly ResearchWatch[]) => {
  watches: ResearchWatch[]
  count: number
}

export type ResearchWatchPassEditRequest = {
  edit: ResearchWatchPassEdit
  resolve: (count: number) => void
}

const pending: ResearchWatchPassEditRequest[] = []

/** Queues an edit; resolves with its count once a pass applied it (or 0 if none could). */
export function queueResearchWatchPassEdit(edit: ResearchWatchPassEdit): Promise<number> {
  return new Promise<number>((resolve) => pending.push({ edit, resolve }))
}

/** The edits a pass takes on: every one queued so far. */
export function takeResearchWatchPassEdits(): ResearchWatchPassEditRequest[] {
  return pending.splice(0)
}

/** Applies the edits in order; one that throws changes nothing and counts 0. */
export function applyResearchWatchPassEdits(
  watches: ResearchWatch[],
  requests: readonly ResearchWatchPassEditRequest[]
): { watches: ResearchWatch[]; edited: number } {
  let next = watches
  let edited = 0
  for (const request of requests) {
    let count = 0
    try {
      const result = request.edit(next)
      next = result.watches
      count = result.count
    } catch (error) {
      console.warn('[research-watch] a watch edit failed', error)
    }
    edited += count
    request.resolve(count)
  }
  return { watches: next, edited }
}

/** An edit a pass never reached (it failed first) must not hang its caller. */
export function abandonResearchWatchPassEdits(
  requests: readonly ResearchWatchPassEditRequest[]
): void {
  for (const request of requests) {
    request.resolve(0)
  }
}
