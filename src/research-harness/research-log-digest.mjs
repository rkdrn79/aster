import { open } from 'node:fs/promises'
import { writeJsonAtomically } from './research-file-transactions.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { readRunManifest } from './research-run-manifest.mjs'
import { clipLine, cleanLogLine, logExtent, scanLines, tailLines } from './research-log-scan.mjs'

const DIGEST_SCHEMA_VERSION = 1
const TAIL_LINES = 20
const TAIL_LINE_CHARS = 200
const HIT_LINE_CHARS = 160
const FULL_SCAN_BYTES = 24 * 1024 * 1024
const HEAD_SCAN_BYTES = 4 * 1024 * 1024
const TAIL_SCAN_BYTES = 16 * 1024 * 1024
const METRIC_TAIL_BYTES = 128 * 1024
const MAX_METRIC_SPLITS = 4
const MAX_METRICS_PER_SPLIT = 10
const FAILED_STATES = new Set(['failed', 'cancelled'])

/**
 * What a log line says went wrong. One line can hit several patterns. Kept narrow on purpose: a
 * digest that cries wolf teaches the agent to ignore it.
 */
export const ERROR_PATTERNS = Object.freeze([
  {
    id: 'oom',
    label: 'out of memory',
    pattern:
      /CUDA out of memory|OutOfMemoryError|\bOOM\b|torch\.cuda\.OutOfMemory|MemoryError|Cannot allocate memory|out of memory/iu
  },
  { id: 'traceback', label: 'Python traceback', pattern: /^Traceback \(most recent call last\)/u },
  {
    id: 'nan',
    label: 'NaN or Inf value',
    pattern: /(?:^|[\s=:,([])(?:nan|[-+]?inf)(?=$|[\s,;)\]])/iu
  },
  {
    id: 'cuda-error',
    label: 'CUDA or NCCL error',
    pattern:
      /CUDA error|CUDA runtime error|cudaError|CUBLAS_STATUS_|CUDNN_STATUS_|NCCL error|device-side assert|illegal memory access/iu
  },
  {
    id: 'killed',
    label: 'killed or cancelled',
    pattern:
      /(?:^|\s)Killed(?:\s|$)|\bSIGKILL\b|oom-kill|DUE TO TIME LIMIT|CANCELLED AT|exit code 137/u
  }
])

function hitOf(line, text) {
  return { line, text: clipLine(text, HIT_LINE_CHARS) }
}

/** Counts and first/last lines of each error pattern; a huge log is read at both ends only. */
async function scanErrorHits(file, extent) {
  const hits = new Map()
  const note = (id, label, line, text) => {
    const hit = hits.get(id)
    if (hit) {
      hit.count += 1
      hit.last = hitOf(line, text)
    } else {
      hits.set(id, { id, label, count: 1, first: hitOf(line, text), last: hitOf(line, text) })
    }
  }
  const testLine = (raw, line) => {
    const text = cleanLogLine(raw)
    const subject = text.length > 2000 ? text.slice(0, 2000) : text
    for (const { id, label, pattern } of ERROR_PATTERNS) {
      if (pattern.test(subject)) {
        note(id, label, line, text)
      }
    }
  }
  if (extent.bytes <= FULL_SCAN_BYTES) {
    await scanLines(file, { onLine: testLine })
    return { hits, scanned: 'all' }
  }
  let seen = 0
  await scanLines(file, {
    onLine: (raw, line) => {
      seen += raw.length + 1
      testLine(raw, line)
      return seen < HEAD_SCAN_BYTES
    }
  })
  await scanLines(file, { from: extent.bytes - TAIL_SCAN_BYTES, onLine: testLine })
  return {
    hits,
    scanned: `first ${HEAD_SCAN_BYTES >> 20} MiB and last ${TAIL_SCAN_BYTES >> 20} MiB`
  }
}

/** The newest metrics row of each split, read from the end of metrics.jsonl. */
export async function lastMetricRows(file) {
  const handle = await open(file, 'r').catch(() => null)
  if (!handle) {
    return []
  }
  try {
    const { size } = await handle.stat()
    const length = Math.min(size, METRIC_TAIL_BYTES)
    const buffer = Buffer.alloc(length)
    await handle.read(buffer, 0, length, size - length)
    const lines = buffer.toString('utf8').split('\n')
    if (size > length) {
      lines.shift()
    }
    const bySplit = new Map()
    for (const line of lines.toReversed()) {
      if (!line.trim()) {
        continue
      }
      let event
      try {
        event = JSON.parse(line)
      } catch {
        continue
      }
      if (!event?.metrics || typeof event.metrics !== 'object' || Array.isArray(event.metrics)) {
        continue
      }
      const split = typeof event.split === 'string' ? event.split : null
      if (bySplit.has(split)) {
        continue
      }
      const metrics = Object.fromEntries(
        Object.entries(event.metrics)
          .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
          .slice(0, MAX_METRICS_PER_SPLIT)
      )
      bySplit.set(split, {
        split,
        step: typeof event.step === 'number' ? event.step : null,
        metrics
      })
      if (bySplit.size >= MAX_METRIC_SPLITS) {
        break
      }
    }
    return [...bySplit.values()].filter((row) => Object.keys(row.metrics).length > 0)
  } finally {
    await handle.close()
  }
}

function slurmOf(manifest) {
  const job = manifest?.job
  if (job?.scheduler !== 'slurm' || !job.jobId) {
    return null
  }
  const keep = ['jobId', 'state', 'reason', 'exitCode', 'elapsed', 'host', 'node', 'observedAt']
  return Object.fromEntries(
    keep.filter((key) => job[key] !== undefined && job[key] !== null).map((key) => [key, job[key]])
  )
}

function tailOf(stderrLines, fromLog) {
  if (stderrLines?.length) {
    return {
      source: 'stderr',
      lines: stderrLines.slice(-TAIL_LINES).map((line) => clipLine(line, TAIL_LINE_CHARS))
    }
  }
  return fromLog?.lines.length
    ? {
        source: 'log',
        lines: fromLog.lines.map((entry) => clipLine(entry.text, TAIL_LINE_CHARS))
      }
    : null
}

/**
 * The small summary of a Run's log that an agent reads instead of the log: last metrics, the
 * last 20 stderr lines on failure, error-pattern hits, and the SLURM state when known. `run exec`
 * passes the stderr lines it saw; without them the log's own last lines stand in.
 */
export async function buildRunDigest(run, { stderrLines = null } = {}) {
  const manifest = await readRunManifest(run.paths).catch(() => null)
  const state = manifest?.execution?.state ?? 'unknown'
  const extent = await logExtent(run.paths.log)
  const scan = extent && extent.bytes > 0 ? await scanErrorHits(run.paths.log, extent) : null
  const errors = scan ? [...scan.hits.values()] : []
  const failed = FAILED_STATES.has(state) || (state !== 'succeeded' && errors.length > 0)
  const fromLog =
    failed && !stderrLines?.length && extent?.bytes
      ? await tailLines(run.paths.log, TAIL_LINES)
      : null
  return {
    schemaVersion: DIGEST_SCHEMA_VERSION,
    run: run.ref,
    generatedAt: new Date().toISOString(),
    state,
    exitCode: manifest?.execution?.exitCode ?? null,
    signal: manifest?.launch?.signal ?? null,
    durationMs: manifest?.launch?.durationMs ?? null,
    log: extent
      ? {
          file: 'train.log',
          bytes: extent.bytes,
          lines: extent.lines,
          scanned: scan?.scanned ?? 'all'
        }
      : null,
    lastMetrics: await lastMetricRows(run.paths.metrics),
    errors,
    tail: failed ? tailOf(stderrLines, fromLog) : null,
    slurm: slurmOf(manifest)
  }
}

/** Builds the digest and writes it next to the log (digest.json). */
export async function writeRunDigest(run, options) {
  const digest = await buildRunDigest(run, options)
  await writeJsonAtomically(run.paths.digest, digest)
  return digest
}

/** The stored digest, or null when there is none or it is unreadable. */
export async function readRunDigest(paths) {
  const handle = await open(paths.digest, 'r').catch(() => null)
  if (!handle) {
    return null
  }
  try {
    const { size } = await handle.stat()
    if (size > 64 * 1024) {
      return null
    }
    const parsed = JSON.parse(await handle.readFile('utf8'))
    return parsed?.schemaVersion === DIGEST_SCHEMA_VERSION ? parsed : null
  } catch {
    return null
  } finally {
    await handle.close()
  }
}

function duration(ms) {
  if (typeof ms !== 'number') {
    return null
  }
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) {
    return `${seconds}s`
  }
  const minutes = Math.floor(seconds / 60)
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

function sizeText(bytes) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
  }
  return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KiB` : `${bytes} B`
}

/** The digest as a few lines of text. */
export function digestLines(digest) {
  const head = [`${digest.run} ${digest.state}`]
  if (digest.exitCode !== null && digest.exitCode !== undefined) {
    head.push(`exit ${digest.exitCode}`)
  }
  if (digest.signal) {
    head.push(`signal ${digest.signal}`)
  }
  const took = duration(digest.durationMs)
  if (took) {
    head.push(`after ${took}`)
  }
  const lines = [
    `Digest: ${head.join(' · ')}${
      digest.log
        ? ` · log ${sizeText(digest.log.bytes)}, ${digest.log.lines} lines`
        : ' · no log here'
    }`
  ]
  for (const row of digest.lastMetrics) {
    const values = Object.entries(row.metrics)
      .map(([name, value]) => `${name} ${Number(value.toPrecision(5))}`)
      .join(' ')
    lines.push(
      `Last metrics${row.split ? ` (${row.split})` : ''}${row.step === null ? '' : ` step ${row.step}`}: ${values}`
    )
  }
  for (const hit of digest.errors) {
    lines.push(
      `${hit.label} x${hit.count}: line ${hit.first.line}${hit.count > 1 ? ` … ${hit.last.line}` : ''}: ${hit.last.text}`
    )
  }
  if (digest.slurm) {
    const { jobId, state, reason, exitCode } = digest.slurm
    lines.push(
      `SLURM job ${jobId}: ${state ?? 'unknown'}${reason ? ` (${reason})` : ''}${exitCode === undefined ? '' : `, exit ${exitCode}`}`
    )
  }
  if (digest.log?.scanned && digest.log.scanned !== 'all') {
    lines.push(`(error patterns read from the ${digest.log.scanned} of the log)`)
  }
  if (digest.tail) {
    lines.push(
      `Last ${digest.tail.lines.length} ${digest.tail.source === 'stderr' ? 'stderr' : 'log'} lines:`,
      ...digest.tail.lines.map((line) => `  ${line}`)
    )
  }
  return lines
}

/** The stored digest, else one built now from the log (not written). */
export async function digestForRun(run) {
  const stored = await readRunDigest(run.paths)
  if (stored) {
    return stored
  }
  const digest = await buildRunDigest(run)
  if (digest.log === null && digest.lastMetrics.length === 0 && digest.slurm === null) {
    throw new HarnessError(
      'log_not_found',
      `${run.ref} has no log, metrics or SLURM job to summarize here`
    )
  }
  return digest
}
