import { hostname } from 'node:os'
import type { ResearchSlurmJob } from '../../shared/research/research-compute-probe'
import {
  heldJobsAsListed,
  type ResearchGpuHostBudget
} from '../../shared/research/research-gpu-budget'
import type { ResearchAttentionSignal } from '../../shared/research/research-inbox'
import { dispatchResearchAttention } from './attention/research-attention-signals'
import { researchComputeRunsHere } from './research-compute-transport'

/** What a read of a host's queue gives: its budget (null with no limits) and every job it listed. */
export type HeldJobsRead = {
  budget: ResearchGpuHostBudget | null
  jobs: readonly ResearchSlurmJob[]
}

// Held behind the budget: the person's card (the inbox's `held-job`, which lives as a signal).

/**
 * A job still held this long after it was submitted is waiting behind the budget, not about to be
 * released on the next minute's pass (a job that fits goes in one pass), so the person is told.
 */
export const HELD_SIGNAL_AFTER_MS = 15 * 60_000

type HeldSeen = {
  since: number
  signalled: boolean
  workDir: string | null
  gpus: number
  /** The project's name as `heldJobs` lists it; the card's hash is built from it. */
  project: string
}

const heldSeen = new Map<string, HeldSeen>()
/** Held jobs the host will release itself, as of its last read: it must not idle out under them. */
let releasableHeld = 0

/** True while this host holds jobs it is to release when GPUs free up. */
export function researchGpuHeldJobsKeepHostBusy(): boolean {
  return releasableHeld > 0
}

function submittedAt(job: ResearchSlurmJob | undefined, fallback: number): number {
  const parsed = job?.submitTime ? Date.parse(job.submitTime) : Number.NaN
  return Number.isFinite(parsed) && parsed <= fallback ? parsed : fallback
}

function heldJobSignal(
  jobId: string,
  seen: Pick<HeldSeen, 'workDir' | 'gpus' | 'project'>
): Pick<ResearchAttentionSignal, 'kind' | 'project' | 'worktreeId' | 'ref'> {
  return {
    kind: 'held-job',
    project: seen.workDir,
    worktreeId: null,
    ref: { jobId, gpus: seen.gpus, server: hostname(), project: seen.project }
  }
}

/**
 * A job the person was told is held is held no more (released, cancelled or gone): says so, so its
 * card leaves the inbox. Silent for a job nobody was told about.
 */
export function resolveHeldJob(key: string, jobId: string): void {
  const seen = heldSeen.get(key)
  heldSeen.delete(key)
  if (!seen?.signalled) {
    return
  }
  dispatchResearchAttention({
    ...heldJobSignal(jobId, seen),
    title: `Job ${jobId} is no longer held`,
    urgency: 'normal',
    resolved: true
  })
}

/**
 * After a read of the queue: a job held past `HELD_SIGNAL_AFTER_MS` raises one `held-job` signal,
 * and a job it was raised for that is no longer held raises the same signal `resolved`, so the
 * person decides when the budget does not free up and the card goes when it does. Only for the
 * host's own jobs (orcad): their folders are on this host.
 */
export function noteHeldResearchGpuJobs(
  targetId: string,
  read: HeldJobsRead,
  now: number = Date.now()
): void {
  const held = read.budget?.held ?? []
  const listed = read.budget ? heldJobsAsListed(read.budget) : []
  const here = researchComputeRunsHere(targetId)
  if (here) {
    releasableHeld = read.budget?.autoRelease ? held.length : 0
  }
  const prefix = `${targetId}:`
  for (const key of heldSeen.keys()) {
    if (key.startsWith(prefix) && !held.some((job) => `${prefix}${job.jobId}` === key)) {
      resolveHeldJob(key, key.slice(prefix.length))
    }
  }
  if (!here) {
    return
  }
  for (const job of held) {
    const key = `${prefix}${job.jobId}`
    const raw = read.jobs.find((entry) => entry.jobId === job.jobId)
    const seen = heldSeen.get(key) ?? {
      since: submittedAt(raw, now),
      signalled: false,
      workDir: raw?.workDir ?? null,
      gpus: job.gpus,
      project: listed.find((entry) => entry.jobId === job.jobId)?.project ?? job.projectKey
    }
    heldSeen.set(key, seen)
    if (seen.signalled || now - seen.since < HELD_SIGNAL_AFTER_MS) {
      continue
    }
    seen.signalled = true
    dispatchResearchAttention({
      ...heldJobSignal(job.jobId, seen),
      title: `Job ${job.jobId} is held behind your GPU limits`,
      urgency: 'high'
    })
  }
}

/** These jobs are held no more (released, cancelled): their cards go, and the host may idle. */
export function noteHeldJobsGone(targetId: string, jobIds: readonly string[]): void {
  if (!researchComputeRunsHere(targetId)) {
    return
  }
  releasableHeld = Math.max(0, releasableHeld - jobIds.length)
  for (const jobId of jobIds) {
    resolveHeldJob(`${targetId}:${jobId}`, jobId)
  }
}

/** Test seam: forgets what was seen. */
export function resetHeldJobSignalsForTests(): void {
  heldSeen.clear()
  releasableHeld = 0
}
