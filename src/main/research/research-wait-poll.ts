/**
 * `researchRun.waitPoll`: one cheap read of every item `aster research wait` is blocked on. The CLI
 * calls it every 30 to 120 s; the model is not involved. Jobs cost one SLURM read for all of them
 * (plus a one-time scontrol per job for its name and StdOut path); Runs cost one status read each.
 */

import type { z } from 'zod'
import { nextResearchJobLogTail } from '../../shared/research/research-job-watch'
import {
  buildResearchJobCheckCommand,
  buildResearchJobFactsCommand,
  normalizeResearchWatchJobId,
  parseResearchJobCheckOutput,
  parseResearchJobFactsOutput,
  researchJobTailLines,
  slurmJobOrArray
} from '../../shared/research/research-job-watch-slurm'
import {
  buildSlurmJobTrackingCommand,
  isTerminalResearchJobState,
  parseSlurmJobTrackingOutput
} from '../../shared/research/research-slurm-accounting'
import {
  emptyResearchWaitObservation,
  RESEARCH_WAIT_LOG_LINES,
  type ResearchWaitObservation,
  type ResearchWaitOutcome,
  type ResearchWaitPollResult
} from '../../shared/research/research-wait'
import type { ResearchRunWaitPollParams } from '../../shared/rpc-contract/research-run-params'
import { observeResearchWaitRun } from './research-wait-run'
import { findResearchSshServer } from './research-gpu-agent-api'
import { localGpuServer, missingGpuServerMessage } from './research-gpu-local-server'
import { runResearchJobShell } from './research-job-watch-check'
import { readResearchRunStatus } from './research-run-status'

type WaitHost = { targetId: string | null; hostLabel: string | null }

const CONCURRENCY = 4
/** Facts (name, StdOut path) learned per poll; the rest follow on the next one. */
const FACTS_PER_POLL = 40
const FACTS_KEPT = 500
const STATE_TEXT_MAX = 80

/** What `scontrol` told about a job while it still knew it, kept so the log is readable later. */
const jobFacts = new Map<string, { name: string | null; stdoutPath: string | null }>()

function factsKey(host: WaitHost, jobId: string): string {
  return `${host.targetId ?? 'local'}:${jobId}`
}

async function mapLimit<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = Array.from({ length: items.length })
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++
      results[index] = await run(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker))
  return results
}

// Why a copy of the watch's resolver: the wait names a host the same way `research watch --job`
// does, and that resolver is private to the watch creation module.
async function resolveWaitHost(server: string | undefined): Promise<WaitHost> {
  if (!server) {
    return { targetId: null, hostLabel: null }
  }
  const target = findResearchSshServer(server)
  if (target) {
    return { targetId: target.id, hostLabel: target.label }
  }
  if (await localGpuServer(server)) {
    return { targetId: null, hostLabel: null }
  }
  throw new Error(await missingGpuServerMessage(server))
}

function shellFailure(result: Awaited<ReturnType<typeof runResearchJobShell>>): string {
  return result.status === 'not-connected'
    ? 'the SSH host is not connected and Aster cannot dial it'
    : result.status === 'error'
      ? result.message
      : ''
}

async function learnJobFacts(host: WaitHost, jobId: string): Promise<void> {
  const read = await runResearchJobShell(host.targetId, buildResearchJobFactsCommand(jobId))
  if (read.status !== 'ok') {
    return
  }
  const facts = parseResearchJobFactsOutput(jobId, read.stdout)
  if (jobFacts.size >= FACTS_KEPT) {
    const oldest = jobFacts.keys().next()
    if (!oldest.done) {
      jobFacts.delete(oldest.value)
    }
  }
  jobFacts.set(factsKey(host, jobId), { name: facts.name, stdoutPath: facts.stdoutPath })
}

async function jobLogTail(host: WaitHost, jobId: string): Promise<string[]> {
  const stdoutPath = jobFacts.get(factsKey(host, jobId))?.stdoutPath
  if (!stdoutPath) {
    return []
  }
  const result = await runResearchJobShell(
    host.targetId,
    buildResearchJobCheckCommand(jobId, stdoutPath, 'tail', 0)
  )
  if (result.status !== 'ok') {
    return []
  }
  const read = parseResearchJobCheckOutput(jobId, result.stdout)
  return nextResearchJobLogTail([], researchJobTailLines(read.tailText, read.logSize)).slice(
    -RESEARCH_WAIT_LOG_LINES
  )
}

function missingJob(host: WaitHost, jobId: string, accounting: boolean): ResearchWaitObservation {
  return {
    ...emptyResearchWaitObservation('job', jobId, host.hostLabel),
    phase: 'missing',
    stateText: 'unknown to SLURM',
    accounting,
    error: `SLURM does not know job ${jobId}${host.hostLabel ? ` on ${host.hostLabel}` : ' on this host'}. Check the id${
      host.targetId === null ? ', or pass --server <name> for a job on another host' : ''
    }.`
  }
}

function jobOutcome(job: NonNullable<ReturnType<typeof slurmJobOrArray>>): ResearchWaitOutcome {
  if (job.state === 'completed') {
    return job.exitCode === null || job.exitCode === 0 ? 'succeeded' : 'failed'
  }
  return job.state === 'cancelled' ? 'cancelled' : 'failed'
}

async function pollJobs(
  ids: readonly string[],
  server?: string
): Promise<ResearchWaitObservation[]> {
  const jobIds = ids.map(normalizeResearchWatchJobId)
  let host: WaitHost
  try {
    host = await resolveWaitHost(server)
  } catch (error) {
    // A host Aster does not know cannot be fixed by waiting: report it as unreadable items.
    const message = error instanceof Error ? error.message : String(error)
    return jobIds.map((id) => ({
      ...emptyResearchWaitObservation('job', id, null),
      phase: 'missing' as const,
      stateText: 'unreadable',
      error: message
    }))
  }
  const tracking = await runResearchJobShell(host.targetId, buildSlurmJobTrackingCommand(jobIds))
  if (tracking.status !== 'ok') {
    throw new Error(
      `Could not ask SLURM about ${jobIds.length === 1 ? `job ${jobIds[0]}` : `${jobIds.length} jobs`}: ${shellFailure(tracking)}`
    )
  }
  const read = parseSlurmJobTrackingOutput(tracking.stdout)
  const seen = jobIds.filter((id) => slurmJobOrArray(read.jobs, id))
  // Learned while SLURM still lists the job: scontrol forgets it a few minutes after it ends.
  const unlearned = seen.filter((id) => !jobFacts.has(factsKey(host, id))).slice(0, FACTS_PER_POLL)
  await mapLimit(unlearned, (id) => learnJobFacts(host, id))
  return mapLimit(jobIds, async (id) => {
    const job = slurmJobOrArray(read.jobs, id)
    if (!job) {
      return missingJob(host, id, read.accounting)
    }
    const ended = isTerminalResearchJobState(job.state)
    const outcome = ended ? jobOutcome(job) : null
    return {
      ...emptyResearchWaitObservation('job', id, host.hostLabel),
      name: jobFacts.get(factsKey(host, id))?.name ?? null,
      phase: ended ? 'ended' : job.state === 'running' ? 'running' : 'queued',
      outcome,
      stateText: job.rawState.slice(0, STATE_TEXT_MAX),
      // Why only at the end: sacct reports 0:0 for a job still running.
      exitCode: ended ? job.exitCode : null,
      elapsed: job.elapsed ?? null,
      reason: job.reason,
      logTail: outcome && outcome !== 'succeeded' ? await jobLogTail(host, id) : [],
      accounting: read.accounting
    }
  })
}

async function pollRuns(
  runs: readonly string[],
  params: z.infer<typeof ResearchRunWaitPollParams>
): Promise<ResearchWaitObservation[]> {
  return mapLimit(runs, async (run) => {
    try {
      const status = await readResearchRunStatus({
        run,
        project: params.project,
        server: params.server,
        cwd: params.cwd
      })
      return observeResearchWaitRun(run, status, Date.now())
    } catch (error) {
      return {
        ...emptyResearchWaitObservation('run', run, null),
        phase: 'missing' as const,
        stateText: 'unreadable',
        error: error instanceof Error ? error.message : String(error)
      }
    }
  })
}

/** The one read behind every poll of `aster research wait`. */
export async function pollResearchWait(
  params: z.infer<typeof ResearchRunWaitPollParams>
): Promise<ResearchWaitPollResult> {
  const jobs = params.jobs ?? []
  const runs = params.runs ?? []
  if (Boolean(jobs.length) === Boolean(runs.length)) {
    throw new Error('Pass exactly one of jobs or runs to wait on.')
  }
  return {
    items: jobs.length
      ? await pollJobs(jobs, params.server)
      : await pollRuns(
          runs.map((run) => run.trim()),
          params
        )
  }
}
