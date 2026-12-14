/** A Run as `research status` reads it, folded to what `research wait` needs. */

import type { ResearchRunAgentStatus } from '../../shared/research/research-run-agent-status'
import { formatResearchMetricValues } from '../../shared/research/research-run-metrics'
import { researchRunOutcome } from '../../shared/research/research-run-watch-evaluation'
import {
  emptyResearchWaitObservation,
  formatResearchWaitElapsed,
  RESEARCH_WAIT_LOG_LINES,
  type ResearchWaitObservation,
  type ResearchWaitOutcome
} from '../../shared/research/research-wait'

function lastMetrics(status: ResearchRunAgentStatus): string | null {
  const last = status.metrics.last
  if (!last || !Object.keys(last.metrics).length) {
    return null
  }
  return `${last.step === null ? '' : `step ${last.step}: `}${formatResearchMetricValues(last.metrics)}`.slice(
    0,
    300
  )
}

function runElapsed(status: ResearchRunAgentStatus, ended: boolean, nowMs: number): string | null {
  const { launch } = status
  const startedMs = launch?.startedAt ? Date.parse(launch.startedAt) : Number.NaN
  const finishedMs = launch?.finishedAt ? Date.parse(launch.finishedAt) : Number.NaN
  if (ended && typeof launch?.durationMs === 'number') {
    return formatResearchWaitElapsed(launch.durationMs)
  }
  if (Number.isNaN(startedMs)) {
    return null
  }
  return formatResearchWaitElapsed(
    (ended && !Number.isNaN(finishedMs) ? finishedMs : nowMs) - startedMs
  )
}

export function observeResearchWaitRun(
  id: string,
  status: ResearchRunAgentStatus,
  nowMs: number
): ResearchWaitObservation {
  const host = status.run.host === 'local' ? null : status.run.host
  const noManifest = status.warnings.find((warning) => warning.startsWith('No run.json'))
  if (noManifest && !status.execution && !status.job) {
    return {
      ...emptyResearchWaitObservation('run', id, host),
      phase: 'missing',
      stateText: 'no run.json',
      error: `${noManifest} Check --run and --project.`
    }
  }
  const outcome = researchRunOutcome({
    execution: status.execution
      ? {
          state: status.execution.state,
          source: status.execution.source,
          exitCode: status.execution.exitCode
        }
      : null,
    job: status.job
      ? { state: status.job.state, reason: status.job.reason, exitCode: status.job.exitCode }
      : null
  })
  const running = status.execution?.state === 'running' || status.job?.state === 'running'
  const state = outcome?.state
  const result: ResearchWaitOutcome | null =
    state === 'succeeded' || state === 'failed' || state === 'cancelled' ? state : null
  return {
    ...emptyResearchWaitObservation('run', id, host),
    phase: result ? 'ended' : running ? 'running' : 'queued',
    outcome: result,
    stateText:
      result ??
      (running ? 'running' : status.job?.state === 'pending' ? 'SLURM job pending' : 'not started'),
    exitCode: result ? (status.execution?.exitCode ?? status.job?.exitCode ?? null) : null,
    elapsed: runElapsed(status, result !== null, nowMs),
    reason: result && result !== 'succeeded' ? (outcome?.evidence.slice(0, 300) ?? null) : null,
    lastMetrics: lastMetrics(status),
    logTail:
      result && result !== 'succeeded'
        ? status.log.lines.slice(-RESEARCH_WAIT_LOG_LINES).map((line) => line.slice(0, 300))
        : []
  }
}
