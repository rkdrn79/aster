// `aster research wait`: what one poll reads of each item, and how the command's arguments parse.
// The loop is in research-wait-loop.ts and the printed summary in research-wait-format.ts.

import { quotePosixShellUnlessPlain } from '../shell-argument-quoting'
import { normalizeResearchWatchJobId } from './research-job-watch-slurm'
import { formatResearchRunName, parseResearchRunName } from './research-run-reference'

/** Claude's background command limit is 30 min by default (2 h at most); stay safely under it. */
export const RESEARCH_WAIT_DEFAULT_TIMEOUT_MS = 25 * 60_000
export const RESEARCH_WAIT_MIN_TIMEOUT_MS = 10_000
export const RESEARCH_WAIT_MAX_TIMEOUT_MS = 24 * 60 * 60_000
export const RESEARCH_WAIT_MAX_ITEMS = 100
/** Reads that fail in a row before the wait gives up with an error. */
export const RESEARCH_WAIT_MAX_FAILED_POLLS = 5
export const RESEARCH_WAIT_LOG_LINES = 5

export type ResearchWaitKind = 'job' | 'run'
export type ResearchWaitMode = 'all' | 'any'

/** `missing`: this host cannot read the item (SLURM does not know the job, no run.json). */
export type ResearchWaitPhase = 'queued' | 'running' | 'ended' | 'missing'
export type ResearchWaitOutcome = 'succeeded' | 'failed' | 'cancelled' | 'unknown'

/** One item as the host read it just now; the same shape for a SLURM job and a Run. */
export type ResearchWaitObservation = {
  kind: ResearchWaitKind
  /** What the caller named: `4242` or `lora-r16/seed-42`. */
  id: string
  /** The job's name. */
  name: string | null
  host: string | null
  phase: ResearchWaitPhase
  /** Set once the phase is `ended`. */
  outcome: ResearchWaitOutcome | null
  /** SLURM's word (`COMPLETED`, `CANCELLED by 1234`) or the Run's (`succeeded`). */
  stateText: string
  exitCode: number | null
  /** `01:02:03` or `1-02:03:04`. */
  elapsed: string | null
  /** Why a queued job waits, or what ended an item (`hit its time limit`). */
  reason: string | null
  /** The last metric row of a Run: `step 100: loss=0.31`. */
  lastMetrics: string | null
  /** The last lines of its log; read once an item ends without succeeding. */
  logTail: string[]
  /** Jobs only: whether the cluster keeps accounting to say how a finished job ended. */
  accounting?: boolean
  /** Why the item could not be read (phase `missing`). */
  error: string | null
}

/** A reading with nothing known yet; a poll fills in what it learned. */
export function emptyResearchWaitObservation(
  kind: ResearchWaitKind,
  id: string,
  host: string | null = null
): ResearchWaitObservation {
  return {
    kind,
    id,
    name: null,
    host,
    phase: 'queued',
    outcome: null,
    stateText: '',
    exitCode: null,
    elapsed: null,
    reason: null,
    lastMetrics: null,
    logTail: [],
    error: null
  }
}

export type ResearchWaitPollResult = { items: ResearchWaitObservation[] }

export type ResearchWaitRequest = {
  kind: ResearchWaitKind
  ids: string[]
  mode: ResearchWaitMode
  timeoutMs: number
  server?: string
  project?: string
}

const DURATION_UNITS_MS: Record<string, number> = {
  d: 86_400_000,
  h: 3_600_000,
  m: 60_000,
  s: 1_000
}

/** `90s`, `25m`, `2h`, `1h30m`, `1.5h`, or bare seconds. */
export function parseResearchWaitDuration(text: string): number {
  const value = text.trim().toLowerCase()
  const bad = (): never => {
    throw new Error(`--timeout takes a duration like 90s, 25m, 2h or 1h30m, not "${text}".`)
  }
  if (/^\d+(?:\.\d+)?$/.test(value)) {
    return Math.round(Number(value) * 1000)
  }
  if (!/^(?:\d+(?:\.\d+)?[dhms])+$/.test(value)) {
    return bad()
  }
  let total = 0
  for (const part of value.matchAll(/(\d+(?:\.\d+)?)([dhms])/g)) {
    total += Number(part[1]) * DURATION_UNITS_MS[part[2]]
  }
  return Math.round(total)
}

/** `25m`, `90s`, `1h30m`: the shortest spelling of a whole number of seconds. */
export function formatResearchWaitDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  return (
    [hours ? `${hours}h` : '', minutes ? `${minutes}m` : '', rest || !seconds ? `${rest}s` : '']
      .filter(Boolean)
      .join('') || '0s'
  )
}

/** sacct's Elapsed spelling: `01:02:03`, or `1-02:03:04` from a day on. */
export function formatResearchWaitElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86_400)
  const pad = (value: number): string => String(value).padStart(2, '0')
  const clock = `${pad(Math.floor((total % 86_400) / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
  return days ? `${days}-${clock}` : clock
}

const POLL_DELAYS_S = [30, 30, 45, 68, 100, 120]

/** Seconds between reads grow from 30 to 120; the cluster is asked rarely, never by the model. */
export function researchWaitDelayMs(attempt: number): number {
  return POLL_DELAYS_S[Math.min(Math.max(0, attempt), POLL_DELAYS_S.length - 1)] * 1000
}

function splitList(text: string): string[] {
  return [...new Set(text.split(/[,\s]+/).filter(Boolean))]
}

export type ResearchWaitArguments = {
  job?: string
  run?: string
  all?: boolean
  any?: boolean
  timeout?: string
  server?: string
  project?: string
}

/** The command line as a request; throws a usage message. */
export function parseResearchWaitRequest(input: ResearchWaitArguments): ResearchWaitRequest {
  if (Boolean(input.job) === Boolean(input.run)) {
    throw new Error(
      'Pass exactly one of --job <slurm-job-id>[,<id>...] or --run <experiment>/<run-id>[,<run>...].'
    )
  }
  if (input.all && input.any) {
    throw new Error('Pass --all (wait for every item, the default) or --any, not both.')
  }
  if (input.job && input.project) {
    throw new Error('--project goes with --run, not --job.')
  }
  const kind: ResearchWaitKind = input.job ? 'job' : 'run'
  const ids = splitList(input.job ?? input.run ?? '').map((entry) =>
    kind === 'job'
      ? normalizeResearchWatchJobId(entry)
      : formatResearchRunName(parseResearchRunName(entry))
  )
  if (!ids.length) {
    throw new Error(`--${kind} needs at least one ${kind === 'job' ? 'job id' : 'Run'}.`)
  }
  if (ids.length > RESEARCH_WAIT_MAX_ITEMS) {
    throw new Error(`Wait on at most ${RESEARCH_WAIT_MAX_ITEMS} ${kind}s at a time.`)
  }
  const timeoutMs =
    input.timeout === undefined
      ? RESEARCH_WAIT_DEFAULT_TIMEOUT_MS
      : parseResearchWaitDuration(input.timeout)
  if (timeoutMs < RESEARCH_WAIT_MIN_TIMEOUT_MS || timeoutMs > RESEARCH_WAIT_MAX_TIMEOUT_MS) {
    throw new Error(
      `--timeout must be between ${formatResearchWaitDuration(RESEARCH_WAIT_MIN_TIMEOUT_MS)} and ${formatResearchWaitDuration(RESEARCH_WAIT_MAX_TIMEOUT_MS)}.`
    )
  }
  return {
    kind,
    ids,
    mode: input.any ? 'any' : 'all',
    timeoutMs,
    ...(input.server ? { server: input.server } : {}),
    ...(input.project ? { project: input.project } : {})
  }
}

/** Comma lists stay bare in the command an agent copies: `--job 4242,4243`. */
function list(ids: readonly string[]): string {
  return ids.every((id) => /^[A-Za-z0-9_./@:-]+$/.test(id))
    ? ids.join(',')
    : quotePosixShellUnlessPlain(ids.join(','))
}

/**
 * The watch that carries on when the wait runs out: the same items, still unfinished, woken once
 * (`all-exit`, `any-exit`; plain `exit` for one item). A watch is saved by Aster and outlives this
 * command and the agent's process.
 */
export function researchWaitHandoverCommand(input: {
  cliName: string
  request: Pick<ResearchWaitRequest, 'kind' | 'mode' | 'server' | 'project'>
  unfinished: readonly string[]
}): string {
  const { request, unfinished } = input
  const on = unfinished.length === 1 ? 'exit' : request.mode === 'any' ? 'any-exit' : 'all-exit'
  const server = request.server ? ` --server ${quotePosixShellUnlessPlain(request.server)}` : ''
  const project = request.project ? ` --project ${quotePosixShellUnlessPlain(request.project)}` : ''
  return `${input.cliName} research watch --${request.kind} ${list(unfinished)} --on ${on}${project}${server}`
}
