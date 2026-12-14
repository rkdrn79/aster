// The blocking half of `aster research wait`: poll, back off, stop when the wait is satisfied or
// out of time. Clock, sleep and the poll itself come in as functions, so a test runs it in no time.

import {
  emptyResearchWaitObservation,
  RESEARCH_WAIT_MAX_FAILED_POLLS,
  researchWaitDelayMs,
  type ResearchWaitMode,
  type ResearchWaitObservation,
  type ResearchWaitRequest
} from './research-wait'

export type ResearchWaitLoopDeps = {
  /** Reads these items now; throws when the host could not be asked. */
  poll: (ids: readonly string[]) => Promise<ResearchWaitObservation[]>
  sleep: (ms: number) => Promise<void>
  now: () => number
  /** A failure no retry can change (an older Aster with no `wait`, a refused argument). */
  isFatalPollError?: (error: unknown) => boolean
}

export type ResearchWaitResult = {
  outcome: 'done' | 'timeout' | 'error'
  /** 0 all that ended succeeded; 1 error; 2 some ended without succeeding; 75 timed out. */
  exitCode: 0 | 1 | 2 | 75
  kind: ResearchWaitRequest['kind']
  mode: ResearchWaitMode
  timedOut: boolean
  error: string | null
  /** Request order, each as last read. */
  items: ResearchWaitObservation[]
  /** Items that had not ended, in request order. */
  unfinished: string[]
  elapsedMs: number
  polls: number
}

type ItemState = { observation: ResearchWaitObservation | null; unreadable: number }

const hasEnded = (state: ItemState | undefined): boolean => state?.observation?.phase === 'ended'

function unreadRow(request: ResearchWaitRequest, id: string): ResearchWaitObservation {
  return { ...emptyResearchWaitObservation(request.kind, id), stateText: 'not read yet' }
}

/** Same wording as the job watch uses for a job SLURM no longer lists. */
function leftTheQueue(accounting: boolean | undefined): string {
  return accounting === false
    ? 'the job left the queue; this cluster keeps no accounting to say how it ended'
    : 'the job left the queue and sacct no longer reports it'
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

type Applied = { fatal: string | null }

/**
 * Folds one poll into the item states. Only the first successful poll treats an unreadable item as
 * a mistake of the caller; later it is a job that left the queue (ended, state unknown) or a read
 * that may succeed next time.
 */
function applyObservations(
  request: ResearchWaitRequest,
  states: Map<string, ItemState>,
  active: readonly string[],
  observations: readonly ResearchWaitObservation[],
  first: boolean
): Applied {
  const byId = new Map(observations.map((observation) => [observation.id, observation]))
  for (const id of active) {
    const state = states.get(id)
    const seen = byId.get(id)
    if (!state) {
      continue
    }
    if (seen && seen.phase !== 'missing') {
      state.observation = seen
      state.unreadable = 0
      continue
    }
    if (first) {
      return {
        fatal:
          seen?.error ??
          `The host did not report ${request.kind === 'job' ? `job ${id}` : `Run ${id}`}.`
      }
    }
    if (request.kind === 'job' && state.observation && seen) {
      state.observation = {
        ...state.observation,
        phase: 'ended',
        outcome: 'unknown',
        stateText: 'state unknown',
        reason: leftTheQueue(seen.accounting)
      }
      continue
    }
    state.unreadable += 1
    if (state.unreadable >= RESEARCH_WAIT_MAX_FAILED_POLLS) {
      return { fatal: seen?.error ?? `${id} could not be read ${state.unreadable} times in a row.` }
    }
  }
  return { fatal: null }
}

function satisfied(request: ResearchWaitRequest, states: Map<string, ItemState>): boolean {
  const ended = request.ids.filter((id) => hasEnded(states.get(id)))
  return request.mode === 'any' ? ended.length > 0 : ended.length === request.ids.length
}

export async function runResearchWaitLoop(
  request: ResearchWaitRequest,
  deps: ResearchWaitLoopDeps
): Promise<ResearchWaitResult> {
  const startedAt = deps.now()
  const deadline = startedAt + request.timeoutMs
  const states = new Map<string, ItemState>(
    request.ids.map((id) => [id, { observation: null, unreadable: 0 }])
  )
  let polls = 0
  let failures = 0
  let attempt = 0
  const finish = (
    outcome: ResearchWaitResult['outcome'],
    error: string | null = null
  ): ResearchWaitResult => {
    const items = request.ids.map((id) => states.get(id)?.observation ?? unreadRow(request, id))
    const ended = items.filter((item) => item.phase === 'ended')
    const exitCode =
      outcome === 'error'
        ? 1
        : outcome === 'timeout'
          ? 75
          : ended.some((item) => item.outcome !== 'succeeded')
            ? 2
            : 0
    return {
      outcome,
      exitCode,
      kind: request.kind,
      mode: request.mode,
      timedOut: outcome === 'timeout',
      error,
      items,
      unfinished: items.filter((item) => item.phase !== 'ended').map((item) => item.id),
      elapsedMs: Math.max(0, deps.now() - startedAt),
      polls
    }
  }
  for (;;) {
    const active = request.ids.filter((id) => !hasEnded(states.get(id)))
    try {
      const observations = await deps.poll(active)
      failures = 0
      polls += 1
      const applied = applyObservations(request, states, active, observations, polls === 1)
      if (applied.fatal) {
        return finish('error', applied.fatal)
      }
    } catch (error) {
      failures += 1
      if (deps.isFatalPollError?.(error) || failures >= RESEARCH_WAIT_MAX_FAILED_POLLS) {
        return finish(
          'error',
          deps.isFatalPollError?.(error)
            ? describeError(error)
            : `Could not read the ${request.kind}${request.ids.length === 1 ? '' : 's'} ${failures} times in a row: ${describeError(error)}`
        )
      }
    }
    if (polls > 0 && satisfied(request, states)) {
      return finish('done')
    }
    const remaining = deadline - deps.now()
    if (remaining <= 0) {
      return finish('timeout')
    }
    await deps.sleep(Math.min(researchWaitDelayMs(attempt), remaining))
    attempt += 1
  }
}
