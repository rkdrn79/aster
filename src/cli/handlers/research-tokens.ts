import { access } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { RESEARCH_RECORD_ROOTS } from '../../shared/research/research-run-reference'
import type {
  ResearchProjectTokenUsageResult,
  ResearchTokenUsage
} from '../../shared/research/research-token-usage-api'
import type { CommandHandler } from '../dispatch'
import { getOptionalStringFlag } from '../flags'
import { printResult } from '../format'
import { findEnvironmentByName } from '../host-selector-alternatives'
import { listEnvironments } from '../runtime/environments'
import { RuntimeClient, RuntimeClientError } from '../runtime-client'

// Why long: the first read of a big project parses gigabytes of transcripts on the host.
const TOKEN_USAGE_TIMEOUT_MS = 120_000
const EXPERIMENTS_SHOWN = 6
const SESSIONS_SHOWN = 5
const REREADS_SHOWN = 3

/** The nearest folder at or above `cwd` with `.aster/project.json` (or an older research/). */
async function findProjectRoot(cwd: string): Promise<string | null> {
  let dir = cwd
  for (;;) {
    for (const records of RESEARCH_RECORD_ROOTS) {
      try {
        await access(join(dir, records, 'project.json'))
        return dir
      } catch {
        // Not here; keep walking up.
      }
    }
    const parent = dirname(dir)
    if (parent === dir) {
      return null
    }
    dir = parent
  }
}

/** A client for the paired Aster server named `server`, where that server's transcripts are. */
function clientForServer(client: RuntimeClient, server: string): RuntimeClient {
  const environments = listEnvironments(client.userDataPath).map(({ id, name }) => ({ id, name }))
  const found = findEnvironmentByName(environments, server)
  if (!found) {
    throw new RuntimeClientError(
      'invalid_argument',
      `No paired Aster server named ${server}. Token use is read on the host that keeps the transcripts: pair it in Aster, or run this command there without --server.`
    )
  }
  return new RuntimeClient(client.userDataPath, TOKEN_USAGE_TIMEOUT_MS, null, found.id)
}

export function formatTokenCount(value: number): string {
  const units: [number, string][] = [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'k']
  ]
  for (const [size, unit] of units) {
    if (value >= size) {
      const scaled = value / size
      return `${scaled >= 100 ? scaled.toFixed(0) : scaled.toPrecision(3)}${unit}`
    }
  }
  return String(value)
}

function formatBytes(bytes: number): string {
  const units: [number, string][] = [
    [1e9, 'GB'],
    [1e6, 'MB'],
    [1e3, 'KB']
  ]
  const unit = units.find(([size]) => bytes >= size)
  return unit ? `${(bytes / unit[0]).toPrecision(3)} ${unit[1]}` : `${bytes} B`
}

function share(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '0%'
}

function windowLabel(usage: ResearchTokenUsage): string {
  return usage.since ? `since ${usage.since.slice(0, 16).replace('T', ' ')} UTC` : 'all history'
}

export function formatTokenUsage(result: ResearchProjectTokenUsageResult): string {
  if (result.usage.status !== 'present') {
    return result.usage.status === 'unreadable'
      ? `Token use could not be read: ${result.usage.reason}`
      : 'No Claude Code sessions ran in this project folder on this host.'
  }
  const usage = result.usage.value
  const { totals } = usage
  const lines = [
    `Token use, ${windowLabel(usage)}: ${totals.sessions} sessions, ${totals.calls.toLocaleString('en-US')} calls`,
    `  cache read ${formatTokenCount(totals.cacheRead)} · cache write ${formatTokenCount(totals.cacheWrite)} · output ${formatTokenCount(totals.output)} · input ${formatTokenCount(totals.input)}`,
    `  subagents ${share(totals.subagentCacheRead, totals.cacheRead)} of cache read · ${totals.compactions} compactions · ${totals.polls} job polls · largest context ${formatTokenCount(totals.maxContext)}`,
    `  cache rewritten after >5 min idle: ${formatTokenCount(totals.cacheWriteAfterIdle)}`,
    'Where cache reads went (the call right after each kind of step):'
  ]
  for (const step of [...usage.steps].sort((left, right) => right.cacheRead - left.cacheRead)) {
    if (step.calls > 0) {
      lines.push(
        `  ${step.kind.padEnd(13)}${share(step.cacheRead, totals.cacheRead).padStart(5)}  ${formatTokenCount(step.cacheRead).padStart(6)}  ${step.calls} calls`
      )
    }
  }
  lines.push(
    `Context size: ${usage.context.map((band) => `${band.band} ${share(band.cacheRead, totals.cacheRead)}`).join(' · ')}`
  )
  if (usage.experiments.length || usage.unattributed.calls) {
    lines.push('By experiment (cache read):')
    for (const experiment of usage.experiments.slice(0, EXPERIMENTS_SHOWN)) {
      lines.push(
        `  ${experiment.slug.padEnd(24)} ${formatTokenCount(experiment.cacheRead).padStart(6)}  ${experiment.runs} runs · ${experiment.sessions} sessions`
      )
    }
    const more = usage.experiments.length - EXPERIMENTS_SHOWN + usage.omitted.experiments
    if (more > 0) {
      lines.push(`  … ${more} more experiments (--json lists them)`)
    }
    if (usage.unattributed.calls) {
      lines.push(
        `  ${'(no Run)'.padEnd(24)} ${formatTokenCount(usage.unattributed.cacheRead).padStart(6)}  ${usage.unattributed.sessions} sessions`
      )
    }
  }
  if (usage.sessions.length) {
    lines.push('Top sessions (cache read):')
    for (const session of usage.sessions.slice(0, SESSIONS_SHOWN)) {
      lines.push(
        `  ${session.id.slice(0, 8)} ${formatTokenCount(session.cacheRead).padStart(6)}  ${session.calls} calls · max ${formatTokenCount(session.maxContext)} · ${session.compactions} compactions${session.run ? ` · ${session.run}` : ''}${session.prompt ? ` · "${session.prompt.slice(0, 40)}"` : ''}`
      )
    }
  }
  const { rereads } = usage
  if (rereads.files) {
    lines.push(
      `Re-reads: ${rereads.files} files read 3+ times in one context, ${formatTokenCount(rereads.chars)} of ${formatTokenCount(rereads.readChars)} chars read (${share(rereads.chars, rereads.readChars)})`
    )
    for (const file of rereads.top.slice(0, REREADS_SHOWN)) {
      lines.push(
        `  ${file.reads}x ${formatTokenCount(file.chars).padStart(6)}  ${file.path.slice(-70)}`
      )
    }
  }
  if (!usage.complete) {
    lines.push(
      `Still reading transcripts: ${formatBytes(usage.pendingBytes)} left. Run again to continue.`
    )
  }
  return lines.join('\n')
}

export const RESEARCH_TOKENS_HANDLERS: Record<string, CommandHandler> = {
  'research tokens': async ({ client, flags, json, cwd }) => {
    const server = getOptionalStringFlag(flags, 'server')
    const named = getOptionalStringFlag(flags, 'project')
    if (server && !named) {
      throw new RuntimeClientError(
        'invalid_argument',
        `Pass --project <project root on ${server}>.`
      )
    }
    if (server && named && !isAbsolute(named)) {
      throw new RuntimeClientError('invalid_argument', '--project must be an absolute path.')
    }
    const project = server
      ? (named ?? '')
      : named
        ? resolve(cwd, named)
        : ((await findProjectRoot(resolve(cwd))) ?? resolve(cwd))
    const target = server ? clientForServer(client, server) : client
    const result = await target.call<ResearchProjectTokenUsageResult>(
      'researchProject.tokenUsage',
      {
        worktree: `path:${project}`,
        since: getOptionalStringFlag(flags, 'since') ?? '7d',
        utcOffsetMinutes: -new Date().getTimezoneOffset()
      },
      { timeoutMs: TOKEN_USAGE_TIMEOUT_MS }
    )
    printResult(result, json, formatTokenUsage)
  }
}
