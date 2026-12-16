/**
 * One watch per chat, thing and conditions. An agent that asks again (after a nudge, a retry or a
 * new turn) gets the watch it already has instead of a second one that wakes it twice for one end.
 * Never across owners: two chats watching one job each want their own wake-up.
 */

import { isResearchJobWatch, type ResearchWatch } from '../../shared/research/research-run-watch'
import { researchWatchOwnerKey } from './research-watch-batch-pass'

/** What is watched, wherever it runs: a job on a host, or a Run in a project on a host. */
export function researchWatchTargetKey(watch: ResearchWatch): string {
  if (isResearchJobWatch(watch)) {
    return `job\0${watch.job.targetId ?? ''}\0${watch.job.jobId}`
  }
  const { run } = watch
  return `run\0${run.targetId ?? ''}\0${run.projectPath}\0${run.experiment}/${run.runId}`
}

function ownerKey(watch: ResearchWatch): string | null {
  return watch.owner ? researchWatchOwnerKey(watch.owner) : null
}

/** Owner, thing and conditions in one key; null for a watch that wakes nobody. */
export function researchWatchRequestKey(watch: ResearchWatch): string | null {
  const owner = ownerKey(watch)
  return owner
    ? [owner, researchWatchTargetKey(watch), ...[...new Set(watch.conditions)].toSorted()].join(
        '\0'
      )
    : null
}

function sameConditions(a: readonly string[], b: readonly string[]): boolean {
  const left = [...new Set(a)].toSorted()
  const right = [...new Set(b)].toSorted()
  return left.length === right.length && left.every((condition, i) => condition === right[i])
}

/** An active watch of the same owner on the same thing for the same conditions, plain or in a sweep. */
export function findActiveDuplicateWatch(
  existing: readonly ResearchWatch[],
  candidate: ResearchWatch
): ResearchWatch | null {
  const owner = ownerKey(candidate)
  if (!owner) {
    return null
  }
  const target = researchWatchTargetKey(candidate)
  return (
    existing.find(
      (watch) =>
        watch.state === 'active' &&
        ownerKey(watch) === owner &&
        researchWatchTargetKey(watch) === target &&
        sameConditions(watch.conditions, candidate.conditions)
    ) ?? null
  )
}

/** The members of an active sweep of the same owner over exactly these things until the same words. */
export function findActiveDuplicateSweep(
  existing: readonly ResearchWatch[],
  members: readonly ResearchWatch[]
): ResearchWatch[] | null {
  const first = members[0]
  const owner = first ? ownerKey(first) : null
  if (!first?.sweep || !owner) {
    return null
  }
  const wanted = new Set(members.map(researchWatchTargetKey))
  const bySweep = new Map<string, ResearchWatch[]>()
  for (const watch of existing) {
    if (watch.sweep && ownerKey(watch) === owner) {
      bySweep.set(watch.sweep.id, [...(bySweep.get(watch.sweep.id) ?? []), watch])
    }
  }
  for (const group of bySweep.values()) {
    const sweep = group[0].sweep!
    const targets = new Set(group.map(researchWatchTargetKey))
    if (
      group.some((watch) => watch.state === 'active') &&
      sameConditions(sweep.until, first.sweep.until) &&
      targets.size === wanted.size &&
      [...wanted].every((key) => targets.has(key))
    ) {
      return group
    }
  }
  return null
}

/**
 * Plain active watches of the same owner on a new sweep's things that watch only for the end:
 * the sweep wakes the agent for those ends, so each would otherwise wake it a second time.
 */
export function plainExitWatchesCoveredBySweep(
  existing: readonly ResearchWatch[],
  members: readonly ResearchWatch[]
): ResearchWatch[] {
  const owner = members[0] ? ownerKey(members[0]) : null
  if (!owner) {
    return []
  }
  const targets = new Set(members.map(researchWatchTargetKey))
  return existing.filter(
    (watch) =>
      watch.state === 'active' &&
      !watch.sweep &&
      ownerKey(watch) === owner &&
      targets.has(researchWatchTargetKey(watch)) &&
      sameConditions(watch.conditions, ['exit'])
  )
}
