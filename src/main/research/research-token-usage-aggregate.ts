import {
  RESEARCH_TOKEN_CONTEXT_BANDS,
  RESEARCH_TOKEN_STEP_KINDS,
  RESEARCH_TOKEN_USAGE_DAYS,
  RESEARCH_TOKEN_USAGE_MAX_EXPERIMENTS,
  RESEARCH_TOKEN_USAGE_MAX_RUNS,
  RESEARCH_TOKEN_USAGE_TOP_REREADS,
  RESEARCH_TOKEN_USAGE_TOP_SESSIONS,
  type ResearchTokenCounts,
  type ResearchTokenUsage,
  type ResearchTokenUsageExperiment,
  type ResearchTokenUsageGroup,
  type ResearchTokenUsageRun,
  type ResearchTokenUsageSession
} from '../../shared/research/research-token-usage-api'
import { addTokenBucket, emptyTokenBucket, type TokenBucket } from './research-token-bucket'
import type { ScannedTranscript } from './research-token-ledger'

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
const REREAD_MIN = 3

/** A Run whose run.json names the Claude Code session that launched it. */
export type ResearchTokenRunLaunch = {
  sessionId: string
  experiment: string
  run: string
  /** Epoch ms the Run started; 0 when run.json records no time. */
  at: number
}

export type TokenUsageAggregateOptions = {
  /** Epoch ms; null for all history. */
  sinceMs: number | null
  now: number
  utcOffsetMinutes: number
  experimentNames: ReadonlyMap<string, string>
}

type SessionAccumulator = {
  id: string
  transcripts: ScannedTranscript[]
  window: TokenBucket
}

type GroupAccumulator = { counts: ResearchTokenCounts; sessions: Set<string>; runs: Set<string> }

function counts(bucket: TokenBucket): ResearchTokenCounts {
  return {
    input: bucket.input,
    cacheRead: bucket.cacheRead,
    cacheWrite: bucket.cacheWrite,
    output: bucket.output,
    calls: bucket.calls
  }
}

function addCounts(target: ResearchTokenCounts, bucket: TokenBucket): void {
  target.input += bucket.input
  target.cacheRead += bucket.cacheRead
  target.cacheWrite += bucket.cacheWrite
  target.output += bucket.output
  target.calls += bucket.calls
}

function emptyCounts(): ResearchTokenCounts {
  return { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, calls: 0 }
}

function group(accumulators: Map<string, GroupAccumulator>, key: string): GroupAccumulator {
  let entry = accumulators.get(key)
  if (!entry) {
    entry = { counts: emptyCounts(), sessions: new Set(), runs: new Set() }
    accumulators.set(key, entry)
  }
  return entry
}

function groupResult(entry: GroupAccumulator): ResearchTokenUsageGroup {
  return { ...entry.counts, sessions: entry.sessions.size }
}

/** The Run a session was working toward at `hour`: the newest it had started, else its first. */
function runAtHour(
  launches: readonly ResearchTokenRunLaunch[],
  hour: number
): ResearchTokenRunLaunch {
  let chosen = launches[0]
  for (const launch of launches) {
    if (Math.floor(launch.at / HOUR_MS) <= hour) {
      chosen = launch
    }
  }
  return chosen
}

function topModel(transcripts: readonly ScannedTranscript[]): string | null {
  const models = new Map<string, number>()
  for (const { state } of transcripts) {
    for (const [model, calls] of Object.entries(state.models)) {
      models.set(model, (models.get(model) ?? 0) + calls)
    }
  }
  return [...models.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? null
}

function isoOrNull(time: number | null): string | null {
  return time === null ? null : new Date(time).toISOString()
}

function sessionRow(
  session: SessionAccumulator,
  launches: readonly ResearchTokenRunLaunch[] | undefined
): ResearchTokenUsageSession {
  const main = session.transcripts.find((transcript) => !transcript.state.subagent)
  const times = session.transcripts.flatMap(({ state }) =>
    state.firstAt === null || state.lastAt === null ? [] : [state.firstAt, state.lastAt]
  )
  const newest = launches?.at(-1)
  return {
    id: session.id,
    prompt: main?.state.prompt ?? null,
    model: topModel(session.transcripts),
    startedAt: isoOrNull(times.length ? Math.min(...times) : null),
    lastAt: isoOrNull(times.length ? Math.max(...times) : null),
    calls: session.window.calls,
    subagentCalls: session.window.subagentCalls,
    cacheRead: session.window.cacheRead,
    cacheWrite: session.window.cacheWrite,
    output: session.window.output,
    maxContext: session.window.maxContext,
    compactions: session.window.compactions,
    polls: session.window.polls,
    run: newest ? `${newest.experiment}/${newest.run}` : null
  }
}

function rereads(sessions: readonly SessionAccumulator[]): ResearchTokenUsage['rereads'] {
  const result: ResearchTokenUsage['rereads'] = {
    files: 0,
    reads: 0,
    chars: 0,
    readChars: 0,
    top: []
  }
  const top: ResearchTokenUsage['rereads']['top'] = []
  for (const session of sessions) {
    for (const { state } of session.transcripts) {
      result.readChars += state.readChars
      for (const [path, [reads, chars]] of Object.entries(state.reads)) {
        if (reads >= REREAD_MIN) {
          result.files += 1
          result.reads += reads
          result.chars += chars
          top.push({ path, reads, chars })
        }
      }
    }
  }
  result.top = top
    .sort((left, right) => right.chars - left.chars)
    .slice(0, RESEARCH_TOKEN_USAGE_TOP_REREADS)
  return result
}

function dayKey(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10)
}

/**
 * Sums transcript aggregates over the window and ties each session's hours to the Runs it launched.
 * Everything here is in memory; the transcripts were parsed (and cached) by the scanner.
 */
export function aggregateTokenUsage(
  transcripts: readonly ScannedTranscript[],
  launches: readonly ResearchTokenRunLaunch[],
  options: TokenUsageAggregateOptions
): Omit<ResearchTokenUsage, 'sources' | 'files' | 'bytes' | 'complete' | 'pendingBytes'> {
  const sinceHour = options.sinceMs === null ? -Infinity : Math.floor(options.sinceMs / HOUR_MS)
  const offsetMs = options.utcOffsetMinutes * 60_000
  const today = Math.floor((options.now + offsetMs) / DAY_MS)
  const firstDay = today - RESEARCH_TOKEN_USAGE_DAYS + 1
  const days = Array.from({ length: RESEARCH_TOKEN_USAGE_DAYS }, (_, index) => ({
    day: dayKey(firstDay + index),
    ...emptyCounts()
  }))
  const launchesBySession = new Map<string, ResearchTokenRunLaunch[]>()
  for (const launch of [...launches].sort((left, right) => left.at - right.at)) {
    const list = launchesBySession.get(launch.sessionId) ?? []
    list.push(launch)
    launchesBySession.set(launch.sessionId, list)
  }

  const sessions = new Map<string, SessionAccumulator>()
  const total = emptyTokenBucket()
  const experiments = new Map<string, GroupAccumulator>()
  const runs = new Map<string, GroupAccumulator>()
  const unattributed: GroupAccumulator = {
    counts: emptyCounts(),
    sessions: new Set(),
    runs: new Set()
  }
  for (const transcript of transcripts) {
    const id = transcript.state.sessionId ?? transcript.key
    let session = sessions.get(id)
    if (!session) {
      session = { id, transcripts: [], window: emptyTokenBucket() }
      sessions.set(id, session)
    }
    session.transcripts.push(transcript)
    const sessionLaunches = launchesBySession.get(id)
    for (const [hourKey, bucket] of Object.entries(transcript.state.hours)) {
      const hour = Number(hourKey)
      const day = Math.floor((hour * HOUR_MS + offsetMs) / DAY_MS) - firstDay
      if (day >= 0 && day < days.length) {
        addCounts(days[day], bucket)
      }
      if (hour < sinceHour) {
        continue
      }
      addTokenBucket(session.window, bucket)
      addTokenBucket(total, bucket)
      if (!sessionLaunches?.length) {
        addCounts(unattributed.counts, bucket)
        unattributed.sessions.add(id)
        continue
      }
      const launch = runAtHour(sessionLaunches, hour)
      const runKey = `${launch.experiment}/${launch.run}`
      const runGroup = group(runs, runKey)
      addCounts(runGroup.counts, bucket)
      runGroup.sessions.add(id)
      const experimentGroup = group(experiments, launch.experiment)
      addCounts(experimentGroup.counts, bucket)
      experimentGroup.sessions.add(id)
      experimentGroup.runs.add(runKey)
    }
  }

  const active = [...sessions.values()].filter(
    (session) => session.window.calls > 0 || session.window.compactions > 0
  )
  const byCacheRead = <T extends { cacheRead: number }>(left: T, right: T): number =>
    right.cacheRead - left.cacheRead
  const experimentRows: ResearchTokenUsageExperiment[] = [...experiments.entries()]
    .map(([slug, entry]) => ({
      ...groupResult(entry),
      slug,
      name: options.experimentNames.get(slug) || slug,
      runs: entry.runs.size
    }))
    .sort(byCacheRead)
  const runRows: ResearchTokenUsageRun[] = [...runs.entries()]
    .map(([key, entry]) => {
      const slash = key.indexOf('/')
      return { ...groupResult(entry), experiment: key.slice(0, slash), run: key.slice(slash + 1) }
    })
    .sort(byCacheRead)
  const sessionRows = active
    .map((session) => sessionRow(session, launchesBySession.get(session.id)))
    .sort(byCacheRead)

  return {
    since: options.sinceMs === null ? null : new Date(sinceHour * HOUR_MS).toISOString(),
    totals: {
      ...counts(total),
      sessions: active.length,
      subagentCalls: total.subagentCalls,
      subagentCacheRead: total.subagentCacheRead,
      compactions: total.compactions,
      polls: total.polls,
      cacheWriteAfterIdle: total.idleWrite,
      maxContext: total.maxContext
    },
    days,
    steps: RESEARCH_TOKEN_STEP_KINDS.map((kind, index) => ({
      kind,
      calls: total.steps[index * 2],
      cacheRead: total.steps[index * 2 + 1]
    })),
    context: RESEARCH_TOKEN_CONTEXT_BANDS.map((band, index) => ({
      band,
      calls: total.context[index * 2],
      cacheRead: total.context[index * 2 + 1]
    })),
    experiments: experimentRows.slice(0, RESEARCH_TOKEN_USAGE_MAX_EXPERIMENTS),
    runs: runRows.slice(0, RESEARCH_TOKEN_USAGE_MAX_RUNS),
    unattributed: groupResult(unattributed),
    sessions: sessionRows.slice(0, RESEARCH_TOKEN_USAGE_TOP_SESSIONS),
    rereads: rereads(active),
    omitted: {
      experiments: Math.max(0, experimentRows.length - RESEARCH_TOKEN_USAGE_MAX_EXPERIMENTS),
      runs: Math.max(0, runRows.length - RESEARCH_TOKEN_USAGE_MAX_RUNS),
      sessions: Math.max(0, sessionRows.length - RESEARCH_TOKEN_USAGE_TOP_SESSIONS)
    }
  }
}
