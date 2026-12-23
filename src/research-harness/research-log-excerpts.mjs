import { lstat, realpath } from 'node:fs/promises'
import { readCatalogView } from './research-catalog.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { runPaths, runReference } from './research-layout.mjs'
import { digestForRun } from './research-log-digest.mjs'
import { cleanLogLine, clipLine, logExtent, scanLines, tailLines } from './research-log-scan.mjs'
import {
  launchedElsewhere,
  readRunManifest,
  resolveRunReference
} from './research-run-manifest.mjs'

/** Output caps: an excerpt is for deciding what to read next, not for reading a log. */
export const MAX_OUTPUT_CHARS = 12_000
export const DEFAULT_TAIL_LINES = 20
export const MAX_TAIL_LINES = 200
export const DEFAULT_CONTEXT_LINES = 2
export const MAX_CONTEXT_LINES = 5
export const DEFAULT_GREP_BLOCKS = 10
export const DEFAULT_SEARCH_EXCERPTS = 10
export const MAX_SEARCH_EXCERPTS = 50
const MAX_BLOCK_LINES = 40
const BLOCKS_PER_RUN = 3
const SHOW_SCAN_BYTES = 512 * 1024 * 1024
const SEARCH_LOG_BYTES = 32 * 1024 * 1024
const SEARCH_TOTAL_BYTES = 256 * 1024 * 1024
const MATCH_SUBJECT_CHARS = 4000

function boundedInteger(value, fallback, max, label) {
  if (value === undefined || value === null) {
    return fallback
  }
  if (!Number.isInteger(value) || value < 1) {
    throw new HarnessError('invalid_argument', `${label} must be a positive integer`)
  }
  return Math.min(value, max)
}

/** A search text as a case-insensitive regular expression: literal unless `regex` is set. */
export function logMatcher(text, { regex = false } = {}) {
  if (typeof text !== 'string' || !text) {
    throw new HarnessError('usage', 'Give a non-empty search text')
  }
  try {
    return new RegExp(regex ? text : text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'iu')
  } catch (error) {
    throw new HarnessError('invalid_argument', `Not a valid regular expression: ${error.message}`)
  }
}

/**
 * Matching lines of one log with a few lines around each, grouped into blocks. `keep: 'last'`
 * reads the whole file and keeps the newest blocks; `keep: 'first'` stops once it has enough.
 * A file bigger than `scanBytes` is read from its last `scanBytes` only.
 */
export async function grepLog(file, matcher, options) {
  const { context, keep, maxBlocks, scanBytes } = options
  const extent = await logExtent(file)
  if (!extent) {
    return null
  }
  const from = extent.bytes > scanBytes ? extent.bytes - scanBytes : 0
  const blocks = []
  let dropped = 0
  let matches = 0
  let before = []
  let open = null
  let after = 0
  let stoppedEarly = false
  const finish = () => {
    if (!open) {
      return
    }
    const block = { from: open[0].n, to: open.at(-1).n, lines: open }
    open = null
    before = []
    if (keep === 'first') {
      blocks.push(block)
    } else {
      blocks.push(block)
      if (blocks.length > maxBlocks) {
        blocks.shift()
        dropped += 1
      }
    }
  }
  await scanLines(file, {
    from,
    onLine: (raw, n) => {
      const cleaned = cleanLogLine(raw)
      const matched = matcher.test(
        cleaned.length > MATCH_SUBJECT_CHARS ? cleaned.slice(0, MATCH_SUBJECT_CHARS) : cleaned
      )
      const entry = { n, text: clipLine(cleaned), match: matched }
      if (matched) {
        matches += 1
        if (!open) {
          if (keep === 'first' && blocks.length >= maxBlocks) {
            stoppedEarly = true
            return false
          }
          open = [...before, entry]
        } else {
          open.push(entry)
        }
        after = context
        if (open.length >= MAX_BLOCK_LINES) {
          finish()
        }
      } else if (open) {
        open.push(entry)
        after -= 1
        if (after <= 0) {
          finish()
        }
      } else {
        before.push(entry)
        if (before.length > context) {
          before.shift()
        }
      }
      return true
    }
  })
  finish()
  return {
    bytes: extent.bytes,
    lines: extent.lines,
    partial: from > 0,
    matches,
    blocks,
    droppedBlocks: dropped,
    stoppedEarly
  }
}

async function resolveRunLog(project, reference) {
  const run = await resolveRunReference(project, reference)
  const extent = await logExtent(run.paths.log)
  return { run, extent }
}

/** Why a Run has no log on this host, in words an agent can act on. */
async function missingLogMessage(run) {
  const manifest = await readRunManifest(run.paths).catch(() => null)
  const elsewhere = launchedElsewhere(manifest)
  if (elsewhere) {
    return `${run.ref} ran on ${elsewhere}, so its train.log is not on this host; run this command there`
  }
  if (manifest?.job?.scheduler === 'slurm') {
    return `${run.ref} is linked to SLURM job ${manifest.job.jobId} but has no train.log here yet; its output is written to the Run's train.log when the job runs on a host that shares this folder`
  }
  return `${run.ref} has no train.log`
}

/**
 * Excerpts of one Run's log. With `grep`: the newest matching lines with context. With `tail`:
 * the last lines. With neither: the Run's digest and its last lines.
 */
export async function showRunLog(projectPath, reference, options = {}) {
  const project = await realpath(projectPath)
  const context = boundedInteger(
    options.context,
    DEFAULT_CONTEXT_LINES,
    MAX_CONTEXT_LINES,
    '--context'
  )
  const { run, extent } = await resolveRunLog(project, reference)
  const file = 'train.log'
  if (options.grep !== undefined && options.grep !== null) {
    const matcher = logMatcher(options.grep, { regex: true })
    if (!extent) {
      throw new HarnessError('log_not_found', await missingLogMessage(run))
    }
    const found = await grepLog(run.paths.log, matcher, {
      context,
      keep: 'last',
      maxBlocks: boundedInteger(options.tail, DEFAULT_GREP_BLOCKS, MAX_TAIL_LINES, '--tail'),
      scanBytes: SHOW_SCAN_BYTES
    })
    return { ref: run.ref, file, mode: 'grep', pattern: options.grep, ...found }
  }
  if (options.tail !== undefined && options.tail !== null) {
    if (!extent) {
      throw new HarnessError('log_not_found', await missingLogMessage(run))
    }
    const count = boundedInteger(options.tail, DEFAULT_TAIL_LINES, MAX_TAIL_LINES, '--tail')
    const tail = await tailLines(run.paths.log, count)
    return {
      ref: run.ref,
      file,
      mode: 'tail',
      bytes: extent.bytes,
      lines: tail.totalLines,
      tail: tail.lines
    }
  }
  const digest = await digestForRun(run).catch(async (error) => {
    throw error?.code === 'log_not_found'
      ? new HarnessError('log_not_found', await missingLogMessage(run))
      : error
  })
  const tail = extent ? await tailLines(run.paths.log, DEFAULT_TAIL_LINES) : null
  return {
    ref: run.ref,
    file,
    mode: 'digest',
    bytes: extent?.bytes ?? null,
    lines: extent?.lines ?? null,
    digest,
    // Why omitted when the digest already carries the failure's tail: the same lines twice.
    tail: digest.tail || !tail ? [] : tail.lines
  }
}

async function catalogRuns(project) {
  const catalog = await readCatalogView(project)
  return catalog.experiments.flatMap((experiment) =>
    (experiment.runs ?? []).map((entry) => ({
      ref: runReference(experiment.slug, entry.id),
      paths: runPaths(project, experiment.slug, entry.id)
    }))
  )
}

/**
 * Searches the logs of a project's Runs (newest log first), or of one Run, for `query`: text,
 * case-insensitive, or a regular expression when written /like this/. Every
 * log is streamed; a log over 32 MiB is read from its last 32 MiB, and the search stops after
 * 256 MiB in all. Each Run contributes at most three excerpts.
 */
export async function searchRunLogs(projectPath, query, options = {}) {
  const project = await realpath(projectPath)
  // Why /.../: a flag would have to be a boolean in the Aster CLI's shared flag list; a query
  // wrapped in slashes reads as a regular expression everywhere.
  const slashed = /^\/(.+)\/$/su.exec(query)
  const matcher = logMatcher(slashed ? slashed[1] : query, { regex: Boolean(slashed) })
  const context = boundedInteger(
    options.context,
    DEFAULT_CONTEXT_LINES,
    MAX_CONTEXT_LINES,
    '--context'
  )
  const limit = boundedInteger(
    options.limit,
    DEFAULT_SEARCH_EXCERPTS,
    MAX_SEARCH_EXCERPTS,
    '--limit'
  )
  const candidates = options.run
    ? [await resolveRunReference(project, options.run)]
    : await catalogRuns(project)
  const withLogs = []
  for (const candidate of candidates) {
    const details = await lstat(candidate.paths.log).catch(() => null)
    if (details?.isFile() && details.size > 0) {
      withLogs.push({ ...candidate, mtimeMs: details.mtimeMs })
    }
  }
  withLogs.sort((left, right) => right.mtimeMs - left.mtimeMs || left.ref.localeCompare(right.ref))
  const results = []
  let excerpts = 0
  let scanned = 0
  let truncated = false
  let matchedRuns = 0
  let totalMatches = 0
  let searched = 0
  for (const candidate of withLogs) {
    if (excerpts >= limit || scanned >= SEARCH_TOTAL_BYTES) {
      truncated = true
      break
    }
    const found = await grepLog(candidate.paths.log, matcher, {
      context,
      keep: 'first',
      maxBlocks: Math.min(BLOCKS_PER_RUN, limit - excerpts),
      scanBytes: SEARCH_LOG_BYTES
    })
    searched += 1
    scanned += Math.min(found?.bytes ?? 0, SEARCH_LOG_BYTES)
    if (!found || found.matches === 0) {
      continue
    }
    matchedRuns += 1
    totalMatches += found.matches
    excerpts += found.blocks.length
    results.push({
      ref: candidate.ref,
      file: 'train.log',
      matches: found.matches,
      moreMatches: found.stoppedEarly,
      partial: found.partial,
      blocks: found.blocks
    })
  }
  return {
    query,
    regex: Boolean(slashed),
    runsWithLogs: withLogs.length,
    runsSearched: searched,
    runsMatching: matchedRuns,
    matches: totalMatches,
    excerpts,
    truncated,
    results
  }
}

function blockText(block) {
  const width = String(block.to).length
  return block.lines.map(
    (line) => `${String(line.n).padStart(width)}${line.match ? ':' : '-'} ${line.text}`
  )
}

function capped(lines) {
  const kept = []
  let size = 0
  for (const line of lines) {
    size += line.length + 1
    if (size > MAX_OUTPUT_CHARS) {
      kept.push(
        `(output capped at ${MAX_OUTPUT_CHARS / 1000} KB; narrow it with --grep or a smaller --tail)`
      )
      return kept
    }
    kept.push(line)
  }
  return kept
}

function grepBlocks(blocks) {
  return blocks.flatMap((block, index) => [...(index ? ['--'] : []), ...blockText(block)])
}

/** `log show` as text: line numbers, `:` on matches and `-` on context, like grep -n. */
export function showLogText(result, digestText) {
  if (result.mode === 'grep') {
    const header = `${result.ref} ${result.file}: ${result.matches} line${result.matches === 1 ? '' : 's'} match /${result.pattern}/${result.partial ? ' (searched the last 512 MiB only)' : ''}${
      result.droppedBlocks
        ? `, showing the last ${result.blocks.length} excerpt${result.blocks.length === 1 ? '' : 's'}`
        : ''
    }`
    return capped([header, ...grepBlocks(result.blocks)]).join('\n')
  }
  if (result.mode === 'tail') {
    const width = String(result.lines).length
    return capped([
      `${result.ref} ${result.file}: last ${result.tail.length} of ${result.lines} lines`,
      ...result.tail.map((line) => `${String(line.n).padStart(width)}  ${line.text}`)
    ]).join('\n')
  }
  const width = String(result.lines ?? 0).length
  return capped([
    ...digestText(result.digest),
    ...(result.tail.length
      ? [
          `Last ${result.tail.length} of ${result.lines} lines:`,
          ...result.tail.map((line) => `${String(line.n).padStart(width)}  ${line.text}`)
        ]
      : [])
  ]).join('\n')
}

export function searchLogText(result) {
  const head = `"${result.query}"${result.regex ? ' (regex)' : ''}: ${result.matches}${result.results.some((item) => item.moreMatches) ? '+' : ''} match${result.matches === 1 ? '' : 'es'} in ${result.runsMatching} of ${result.runsWithLogs} Run logs`
  if (result.results.length === 0) {
    return `${head}. Nothing found${result.runsWithLogs === 0 ? '; no Run has a train.log on this host' : ''}.`
  }
  const lines = [head]
  for (const item of result.results) {
    lines.push(
      `== ${item.ref} ${item.file}: ${item.matches}${item.moreMatches ? '+' : ''} match${item.matches === 1 ? '' : 'es'}${item.partial ? ' (last 32 MiB only)' : ''}`,
      ...grepBlocks(item.blocks)
    )
  }
  if (result.truncated) {
    lines.push('More Runs were not searched; pass --run <experiment>/<run> or a larger --limit.')
  }
  lines.push('Read one Run: log show --run <experiment>/<run> --grep <regex>')
  return capped(lines).join('\n')
}
