import { describeResearchJobState } from '../../shared/research/research-job-watch'
import { formatResearchRunName } from '../../shared/research/research-run-reference'
import {
  isResearchJobWatch,
  type ResearchSweepCondition,
  type ResearchWatch,
  type ResearchWatchSweep
} from '../../shared/research/research-run-watch'
import { describeResearchWatchRunState } from '../../shared/research/research-run-watch-evaluation'
import {
  researchSweepMemberState,
  type ResearchSweepEvaluation
} from '../../shared/research/research-watch-sweep'
import { researchRunStatusCommand } from './research-run-watch-advance'

// The one message a sweep sends: every member on one line, the log tail of each one that went
// wrong, and what is still running.

const MEMBER_LOG_LINES = 5

function memberLabel(watch: ResearchWatch): string {
  if (isResearchJobWatch(watch)) {
    const { job } = watch
    return `SLURM job ${job.jobId}${job.name ? ` (${job.name})` : ''}${job.hostLabel ? ` on ${job.hostLabel}` : ''}`
  }
  return `Run ${formatResearchRunName(watch.run)}${watch.run.hostLabel ? ` on ${watch.run.hostLabel}` : ''}`
}

function memberState(watch: ResearchWatch): string {
  if (isResearchJobWatch(watch)) {
    return describeResearchJobState(watch.jobState)
  }
  return describeResearchWatchRunState(watch.runState, watch.lastMetrics)
}

function memberLines(watch: ResearchWatch): string[] {
  const state = researchSweepMemberState(watch)
  if (state.phase === 'cancelled') {
    return [`- ${memberLabel(watch)}: watch cancelled`]
  }
  if (state.phase === 'running') {
    return [`- ${memberLabel(watch)}: still running (${memberState(watch)})`]
  }
  const lines = [`- ${memberLabel(watch)}: ${memberState(watch)}`]
  if (state.outcome !== 'succeeded') {
    if (isResearchJobWatch(watch)) {
      if (watch.logTail.length) {
        lines.push(
          '  last log lines:',
          ...watch.logTail.slice(-MEMBER_LOG_LINES).map((l) => `    ${l}`)
        )
      }
    } else {
      lines.push(`  details: ${researchRunStatusCommand(watch)}`)
    }
  }
  return lines
}

export function describeResearchSweepTrigger(
  because: ResearchSweepCondition,
  evaluation: ResearchSweepEvaluation,
  sweep: ResearchWatchSweep
): string {
  const counted = evaluation.ended.length + evaluation.cancelled.length
  switch (because) {
    case 'all-exit':
      return `all ${sweep.size} ended`
    case 'any-exit':
      return `${evaluation.ended.length} of ${sweep.size} ended`
    case 'any-failed':
      return `one failed (${counted} of ${sweep.size} ended)`
  }
}

/** What the sweep tells the agent when its condition holds. */
export function formatResearchSweepDelivery(
  members: readonly ResearchWatch[],
  sweep: ResearchWatchSweep,
  because: ResearchSweepCondition,
  evaluation: ResearchSweepEvaluation
): string {
  const lines = [
    `[Aster research watch sweep ${sweep.id}] ${describeResearchSweepTrigger(because, evaluation, sweep)}:`,
    ...members.flatMap(memberLines)
  ]
  if (evaluation.running.length) {
    lines.push(
      `${evaluation.running.length} still running. This sweep is closed and wakes you no more; watch them again if you still need them.`
    )
  }
  const notes = [...new Set(members.flatMap((member) => (member.message ? [member.message] : [])))]
  if (notes.length) {
    lines.push(`Your note: ${notes.join(' / ')}`)
  }
  return lines.join('\n')
}

export function researchSweepTitle(
  sweep: ResearchWatchSweep,
  because: ResearchSweepCondition,
  evaluation: ResearchSweepEvaluation
): string {
  return `Sweep ${sweep.id}: ${describeResearchSweepTrigger(because, evaluation, sweep)}`
}
