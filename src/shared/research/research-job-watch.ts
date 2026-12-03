import type { ResearchJobWatch, ResearchWatchJobState } from './research-run-watch'
import {
  formatResearchWatchCondition,
  parseResearchWatchConditions,
  type ResearchWatchCondition
} from './research-run-watch-conditions'
import type { ResearchWatchFiring } from './research-run-watch-evaluation'
import {
  isTerminalResearchJobState,
  type ResearchSlurmJobObservation
} from './research-slurm-accounting'

const LOG_TAIL_LINES = 5
const LOG_LINE_CHARS = 300

export function nextResearchJobLogTail(
  previous: readonly string[],
  lines: readonly string[]
): string[] {
  return [...previous, ...lines.map((line) => line.trimEnd().slice(0, LOG_LINE_CHARS))].slice(
    -LOG_TAIL_LINES
  )
}

export function researchWatchJobState(job: ResearchSlurmJobObservation): ResearchWatchJobState {
  return {
    state: job.state,
    rawState: job.rawState.slice(0, 120),
    reason: job.reason?.slice(0, 500) ?? null,
    exitCode: job.exitCode,
    signal: job.signal,
    startedAt: job.startedAt,
    endedAt: job.endedAt,
    elapsed: job.elapsed ?? null
  }
}

/** `COMPLETED, exit 0, elapsed 01:02:03` — the words SLURM used, then what it measured. */
export function describeResearchJobState(state: ResearchWatchJobState | null): string {
  if (!state) {
    return 'state not read yet'
  }
  const parts = [state.rawState || state.state]
  // Why only at the end: sacct reports 0:0 for a job still running.
  if (state.exitCode !== null && isTerminalResearchJobState(state.state)) {
    parts.push(`exit ${state.exitCode}${state.signal ? ` (signal ${state.signal})` : ''}`)
  }
  if (state.elapsed) {
    parts.push(`elapsed ${state.elapsed}`)
  }
  if (state.reason) {
    parts.push(state.reason)
  }
  return parts.join(', ')
}

export type ResearchJobWatchObservation = {
  now: string
  /** Null when neither sacct nor squeue knows the job any more. */
  job: ResearchSlurmJobObservation | null
  accounting: boolean
  newLogLines: readonly string[]
  /** The stdout file grew since the last check. */
  progressed: boolean
}

type JobOutcome = { kind: 'succeeded' | 'failed' | 'unknown'; evidence: string }

function jobOutcome(
  watch: Pick<ResearchJobWatch, 'jobState'>,
  observation: ResearchJobWatchObservation
): JobOutcome | null {
  const { job } = observation
  if (job && isTerminalResearchJobState(job.state)) {
    const evidence = `SLURM job ${describeResearchJobState(researchWatchJobState(job))}`
    const succeeded = job.state === 'completed' && (job.exitCode === null || job.exitCode === 0)
    return { kind: succeeded ? 'succeeded' : 'failed', evidence }
  }
  // Why only after it was seen: a job sacct has not caught up with yet is not over.
  if (!job && watch.jobState) {
    return {
      kind: 'unknown',
      evidence: observation.accounting
        ? 'the job left the queue and sacct no longer reports it'
        : 'the job left the queue; this cluster keeps no accounting to say how it ended'
    }
  }
  return null
}

function firstLogMatch(
  lines: readonly string[],
  condition: Extract<ResearchWatchCondition, { kind: 'log' }>
): string | null {
  const pattern = new RegExp(condition.source, condition.flags.replace(/[gy]/g, ''))
  const line = lines.find((entry) => pattern.test(entry))
  return line === undefined ? null : `log line: ${line.trim().slice(0, 300)}`
}

function startedEvidence(job: ResearchSlurmJobObservation | null, ended: boolean): string | null {
  if (job && job.state === 'running') {
    return `the job is running${job.startedAt ? ` since ${job.startedAt}` : ''}`
  }
  return ended ? 'the job left the queue' : null
}

export function evaluateResearchJobWatch(
  watch: Pick<ResearchJobWatch, 'conditions' | 'fired' | 'lastProgressAt' | 'jobState'>,
  observation: ResearchJobWatchObservation
): { firings: ResearchWatchFiring[]; lastProgressAt: string; ended: boolean } {
  const already = new Set(watch.fired.map((event) => event.condition))
  const outcome = jobOutcome(watch, observation)
  const running = observation.job?.state === 'running'
  const lastProgressAt = observation.progressed || !running ? observation.now : watch.lastProgressAt
  const firings: ResearchWatchFiring[] = []
  let endReported = false
  const fire = (condition: string, evidence: string | null, endsIt = false): void => {
    if (evidence !== null && !already.has(condition)) {
      firings.push({ condition, implicit: false, evidence })
      already.add(condition)
      endReported ||= endsIt
    }
  }
  const conditions = watch.conditions.flatMap((text) => {
    try {
      return [parseResearchWatchConditions([text])[0]]
    } catch {
      return []
    }
  })
  for (const condition of conditions) {
    const key = formatResearchWatchCondition(condition)
    switch (condition.kind) {
      case 'exit':
        fire(key, outcome?.evidence ?? null, true)
        break
      case 'failed':
        fire(key, outcome?.kind === 'failed' ? outcome.evidence : null, true)
        break
      case 'succeeded':
        fire(key, outcome?.kind === 'succeeded' ? outcome.evidence : null, true)
        break
      case 'started':
        fire(key, startedEvidence(observation.job, outcome !== null))
        break
      case 'log':
        fire(key, firstLogMatch(observation.newLogLines, condition))
        break
      case 'stall': {
        const quietMs = Date.parse(observation.now) - Date.parse(lastProgressAt)
        fire(
          key,
          !outcome && running && quietMs >= condition.minutes * 60_000
            ? `no new output for ${Math.floor(quietMs / 60_000)} min`
            : null
        )
        break
      }
      default:
        break
    }
  }
  // Why any end: an agent asleep on `failed` must still learn the job finished another way.
  if (outcome && !endReported && !already.has('exit')) {
    firings.push({ condition: 'exit', implicit: true, evidence: outcome.evidence })
  }
  return { firings, lastProgressAt, ended: outcome !== null }
}
