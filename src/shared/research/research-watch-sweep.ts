import {
  isResearchJobWatch,
  RESEARCH_SWEEP_CONDITIONS,
  type ResearchSweepCondition,
  type ResearchWatch
} from './research-run-watch'
import { researchRunOutcome } from './research-run-watch-evaluation'
import { isTerminalResearchJobState } from './research-slurm-accounting'

// A sweep is `research watch --job a,b,c --on all-exit`: one watch per member, one wake-up for
// the whole set. This is what decides when the set is done and how each member ended.

/** Most members one sweep takes; the active-watch cap is 200. */
export const MAX_RESEARCH_SWEEP_MEMBERS = 100

const SWEEP_WORDS: ReadonlySet<string> = new Set(RESEARCH_SWEEP_CONDITIONS)

export function isResearchSweepCondition(text: string): text is ResearchSweepCondition {
  return SWEEP_WORDS.has(text)
}

/** Splits `a,b,c` as `--job` / `--run` take it; empty parts and repeats are dropped. */
export function splitResearchWatchTargets(text: string): string[] {
  return [
    ...new Set(
      text
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
    )
  ]
}

/**
 * The sweep words in `--on` values, or null when there are none. A sweep takes only sweep words:
 * each member is watched for its end, whatever else was asked.
 */
export function parseResearchSweepConditions(
  values: readonly string[]
): ResearchSweepCondition[] | null {
  const parts = values.flatMap((value) => value.split(',').map((part) => part.trim().toLowerCase()))
  const sweep = parts.filter(isResearchSweepCondition)
  if (!sweep.length) {
    return null
  }
  const other = parts.filter((part) => part && !isResearchSweepCondition(part))
  if (other.length) {
    throw new Error(
      `A sweep takes only ${RESEARCH_SWEEP_CONDITIONS.join(', ')}; remove ${other.join(', ')} or watch each target on its own.`
    )
  }
  return [...new Set(sweep)]
}

/** What one `--on` sweep word means for a single target: the plain condition it stands for. */
export function singleTargetSweepCondition(until: readonly ResearchSweepCondition[]): string {
  return until.length === 1 && until[0] === 'any-failed' ? 'failed' : 'exit'
}

export type ResearchSweepMemberOutcome = 'succeeded' | 'failed' | 'cancelled' | 'unknown'

export type ResearchSweepMemberState =
  | { phase: 'running' }
  | { phase: 'cancelled' }
  | { phase: 'ended'; outcome: ResearchSweepMemberOutcome }

function jobMemberOutcome(
  watch: Extract<ResearchWatch, { kind: 'job' }>
): ResearchSweepMemberOutcome {
  const job = watch.jobState
  if (!job || !isTerminalResearchJobState(job.state)) {
    return 'unknown'
  }
  if (job.state === 'cancelled') {
    return 'cancelled'
  }
  return job.state === 'completed' && (job.exitCode === null || job.exitCode === 0)
    ? 'succeeded'
    : 'failed'
}

function runMemberOutcome(
  watch: Exclude<ResearchWatch, { kind: 'job' }>
): ResearchSweepMemberOutcome {
  const state = watch.runState
  const outcome = researchRunOutcome({
    execution: state?.execution
      ? { state: state.execution, source: state.executionSource, exitCode: null }
      : null,
    job: state?.job ? { state: state.job, reason: state.jobReason, exitCode: null } : null
  })
  return outcome?.state === 'succeeded' ||
    outcome?.state === 'failed' ||
    outcome?.state === 'cancelled'
    ? outcome.state
    : 'unknown'
}

export function researchSweepMemberState(watch: ResearchWatch): ResearchSweepMemberState {
  if (watch.state === 'cancelled') {
    return { phase: 'cancelled' }
  }
  // Members watch for `exit`, so an ended member is done or has its exit event.
  const ended = watch.state === 'done' || watch.fired.some((event) => event.condition === 'exit')
  if (!ended) {
    return { phase: 'running' }
  }
  return {
    phase: 'ended',
    outcome: isResearchJobWatch(watch) ? jobMemberOutcome(watch) : runMemberOutcome(watch)
  }
}

export type ResearchSweepEvaluation = {
  /** The sweep word that holds now; null while the sweep keeps waiting. */
  because: ResearchSweepCondition | null
  ended: ResearchWatch[]
  running: ResearchWatch[]
  cancelled: ResearchWatch[]
}

/**
 * Whether the sweep wakes its agent now. `all-exit`: every member that was not cancelled has
 * ended. `any-exit`: one member ended. `any-failed`: one member ended badly. The first word of
 * `until` that holds is the reason, in the order the sweep was asked.
 */
export function evaluateResearchSweep(
  members: readonly ResearchWatch[],
  until: readonly ResearchSweepCondition[]
): ResearchSweepEvaluation {
  const ended: ResearchWatch[] = []
  const running: ResearchWatch[] = []
  const cancelled: ResearchWatch[] = []
  let failed = 0
  for (const member of members) {
    const state = researchSweepMemberState(member)
    if (state.phase === 'running') {
      running.push(member)
    } else if (state.phase === 'cancelled') {
      cancelled.push(member)
    } else {
      ended.push(member)
      failed += state.outcome === 'failed' || state.outcome === 'cancelled' ? 1 : 0
    }
  }
  const holds = (word: ResearchSweepCondition): boolean => {
    switch (word) {
      case 'all-exit':
        return ended.length > 0 && running.length === 0
      case 'any-exit':
        return ended.length > 0
      case 'any-failed':
        return failed > 0
    }
  }
  return { because: until.find(holds) ?? null, ended, running, cancelled }
}

export type ResearchWatchPlan =
  | { kind: 'single'; target: string; on: string[] }
  | {
      kind: 'sweep'
      targets: string[]
      until: ResearchSweepCondition[]
    }

/**
 * Reads `--job` / `--run` and `--on` together: one target is a plain watch (a lone sweep word
 * stands for `exit`, or `failed`), several are a sweep and need a sweep word.
 */
export function planResearchWatch(input: {
  /** The `--job` or `--run` text. */
  targets: string
  on: readonly string[]
}): ResearchWatchPlan {
  const targets = splitResearchWatchTargets(input.targets)
  const until = parseResearchSweepConditions(input.on)
  if (targets.length > 1) {
    if (!until) {
      throw new Error(
        `${targets.length} targets need --on all-exit, any-exit or any-failed (one wake-up for all of them), or one watch each.`
      )
    }
    if (targets.length > MAX_RESEARCH_SWEEP_MEMBERS) {
      throw new Error(`A sweep takes at most ${MAX_RESEARCH_SWEEP_MEMBERS} targets.`)
    }
    return { kind: 'sweep', targets, until }
  }
  const target = targets[0] ?? input.targets.trim()
  return {
    kind: 'single',
    target,
    on: until ? [singleTargetSweepCondition(until)] : [...input.on]
  }
}
