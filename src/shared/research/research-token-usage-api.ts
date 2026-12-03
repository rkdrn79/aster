import { z } from 'zod'
import { WorktreeSelector } from '../rpc-contract/files-target-params'
import { OptionalString } from '../rpc-contract/rpc-param-primitives'
import type {
  RESEARCH_PROJECT_API_VERSION,
  ResearchProjectFile,
  ResearchProjectFileStatus
} from './research-project-api'

/**
 * `researchProject.tokenUsage`: what the Claude Code sessions launched in a project spent, read from
 * their transcripts on the host that owns the project. Results share RESEARCH_PROJECT_API_VERSION.
 */
export const ResearchProjectTokenUsageParams = WorktreeSelector.extend({
  /** `7d`, `24h`, `30m` or an ISO time; absent for all history. */
  since: OptionalString,
  /** The caller's UTC offset, so `days` are the caller's calendar days. */
  utcOffsetMinutes: z
    .unknown()
    .transform((value) =>
      typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= 14 * 60
        ? value
        : undefined
    )
    .optional()
})

/**
 * What came right before a call: the call re-reads the whole context once for it. `job-wait` is a
 * shell command that waits on or checks a job (sleep, squeue, a log tail), `command` any other
 * shell command, `other` other tools or nothing (the first call, the call after a compaction).
 */
export const RESEARCH_TOKEN_STEP_KINDS = [
  'job-wait',
  'file-read',
  'search',
  'edit',
  'command',
  'subagent',
  'user-message',
  'other'
] as const
export type ResearchTokenStepKind = (typeof RESEARCH_TOKEN_STEP_KINDS)[number]

/** Context size of a call (input + cache read + cache write), in tokens. */
export const RESEARCH_TOKEN_CONTEXT_BANDS = [
  'under-100k',
  '100k-300k',
  '300k-600k',
  'over-600k'
] as const
export type ResearchTokenContextBand = (typeof RESEARCH_TOKEN_CONTEXT_BANDS)[number]

export const RESEARCH_TOKEN_USAGE_DAYS = 14
export const RESEARCH_TOKEN_USAGE_TOP_SESSIONS = 10
export const RESEARCH_TOKEN_USAGE_MAX_EXPERIMENTS = 30
export const RESEARCH_TOKEN_USAGE_MAX_RUNS = 50
export const RESEARCH_TOKEN_USAGE_TOP_REREADS = 5

export type ResearchTokenCounts = {
  input: number
  cacheRead: number
  cacheWrite: number
  output: number
  /** API calls, each streamed message counted once. */
  calls: number
}

export type ResearchTokenUsageTotals = ResearchTokenCounts & {
  sessions: number
  /** Calls made inside subagents, and their cache reads. */
  subagentCalls: number
  subagentCacheRead: number
  compactions: number
  /** Job-wait commands run (see RESEARCH_TOKEN_STEP_KINDS). */
  polls: number
  /** Cache writes of calls made more than 5 minutes after the previous call: the cache had expired. */
  cacheWriteAfterIdle: number
  /** Largest context of one call. */
  maxContext: number
}

export type ResearchTokenUsageDay = ResearchTokenCounts & {
  /** `YYYY-MM-DD` in the caller's UTC offset. */
  day: string
}

export type ResearchTokenUsageStep = {
  kind: ResearchTokenStepKind
  calls: number
  /** Cache read of the calls that followed this kind of step. */
  cacheRead: number
}

export type ResearchTokenUsageContext = {
  band: ResearchTokenContextBand
  calls: number
  cacheRead: number
}

export type ResearchTokenUsageGroup = ResearchTokenCounts & { sessions: number }

export type ResearchTokenUsageExperiment = ResearchTokenUsageGroup & {
  slug: string
  name: string
  /** Runs launched by the sessions counted here. */
  runs: number
}

export type ResearchTokenUsageRun = ResearchTokenUsageGroup & {
  experiment: string
  run: string
}

export type ResearchTokenUsageSession = {
  /** Claude Code session ID, the transcript's file name. */
  id: string
  /** The first thing the person asked, at most 80 characters; null when none was found. */
  prompt: string | null
  /** The model of most of the session's own calls. */
  model: string | null
  startedAt: string | null
  lastAt: string | null
  calls: number
  subagentCalls: number
  cacheRead: number
  cacheWrite: number
  output: number
  maxContext: number
  compactions: number
  polls: number
  /** The newest Run the session launched, as `<experiment>/<run-id>`; null when none. */
  run: string | null
}

export type ResearchTokenUsageRereads = {
  /** Files one context read 3 or more times. */
  files: number
  reads: number
  /** Characters returned by those reads, and by every file read. */
  chars: number
  readChars: number
  top: { path: string; reads: number; chars: number }[]
}

export type ResearchTokenUsage = {
  /** Transcript folders read on the host. */
  sources: string[]
  files: number
  bytes: number
  /** The window's start as an ISO time; null for all history. Hour-aligned. */
  since: string | null
  totals: ResearchTokenUsageTotals
  /** The last RESEARCH_TOKEN_USAGE_DAYS days, oldest first, whatever `since` is. */
  days: ResearchTokenUsageDay[]
  /** Every step kind, in RESEARCH_TOKEN_STEP_KINDS order. */
  steps: ResearchTokenUsageStep[]
  context: ResearchTokenUsageContext[]
  /**
   * Sessions are tied to Runs by the session ID run.json records; a session that launched several
   * Runs is split at each Run's start, by the hour. Largest cache read first.
   */
  experiments: ResearchTokenUsageExperiment[]
  runs: ResearchTokenUsageRun[]
  /** Sessions that launched no Run of this project. */
  unattributed: ResearchTokenUsageGroup
  /** Largest cache read first. */
  sessions: ResearchTokenUsageSession[]
  /** Counted over the sessions active in the window. */
  rereads: ResearchTokenUsageRereads
  omitted: { experiments: number; runs: number; sessions: number }
  /** False when this read ran out of its parse budget; read again to continue. */
  complete: boolean
  /** Transcript bytes not parsed yet. */
  pendingBytes: number
}

export type ResearchProjectTokenUsageResult = {
  version: typeof RESEARCH_PROJECT_API_VERSION
  /** The project catalog that ties sessions to Runs. */
  catalog: ResearchProjectFileStatus
  /** `absent` when no Claude Code session ever ran in the project folder on this host. */
  usage: ResearchProjectFile<ResearchTokenUsage>
  readAt: string
}

const RELATIVE_SINCE = /^(\d{1,4})\s*([mhdw])$/i
const UNIT_MS: Readonly<Record<string, number>> = {
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000
}

/**
 * The start of a `since` window in epoch ms: `7d`, `24h`, `30m`, `2w`, or an ISO date or time.
 * Null for `all` or nothing; throws on anything else.
 */
export function parseResearchTokenSince(value: string | undefined, now: number): number | null {
  const text = value?.trim() ?? ''
  if (!text || text.toLowerCase() === 'all') {
    return null
  }
  const relative = RELATIVE_SINCE.exec(text)
  if (relative) {
    return now - Number(relative[1]) * (UNIT_MS[relative[2].toLowerCase()] ?? 0)
  }
  const time = /^\d{4}-\d{2}-\d{2}/.test(text) ? Date.parse(text) : Number.NaN
  if (!Number.isFinite(time)) {
    throw new Error(`Invalid since: ${text}. Use 7d, 24h, 30m, all, or an ISO date.`)
  }
  return time
}
