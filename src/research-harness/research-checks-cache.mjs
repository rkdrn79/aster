import { createHash, randomBytes } from 'node:crypto'
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { localStatePaths, projectLayout } from './research-layout.mjs'
import { MISSING, signatureOf } from './research-run-index-reader.mjs'
import { indexedRecord } from './research-run-index.mjs'
import { runOutputsPath } from './research-run-outputs.mjs'

// Per-Run check results (research-checks.mjs) kept per Experiment, so a check of thousands of Runs
// reads only the Runs that changed. Every result is keyed by the stat signature (inode, size,
// mtime, ctime) of each file it was computed from, plus what else it depends on (the brief's
// primary metric, the baseline's files, a later attempt); a key that differs is computed again.
// The CLI keeps the results in `.aster/local/check-cache/<experiment>.json` (git-ignored); a
// long-lived host keeps them in memory. Concurrent writers need no lock: the last whole file
// wins, and an entry that no longer matches its files is never used.

const CACHE_VERSION = 1
const MAX_CACHE_BYTES = 64 * 1024 * 1024
const MAX_MANIFEST_BYTES = 1024 * 1024
/** A finished Run's input files are stat'ed again after this long, when a caller allows reuse. */
export const CHECK_INPUTS_RECHECK_MS = 60_000
const TERMINAL_STATES = new Set(['succeeded', 'failed', 'cancelled'])

let persistent = false
const caches = new Map()

/** The CLI keeps check results on disk between processes; long-lived hosts keep memory only. */
export function setCheckCachePersistence(value) {
  persistent = Boolean(value)
}

export function checkCacheFile(project, slug) {
  return path.join(localStatePaths(project).root, 'check-cache', `${slug}.json`)
}

/** A short hash of what decides the rules' output: their code and the cache format. */
export function rulesFingerprint(parts) {
  return createHash('sha256')
    .update(`${CACHE_VERSION}\0${parts.join('\0')}`)
    .digest('hex')
    .slice(0, 24)
}

async function readStored(project, slug, rules) {
  if (!persistent || projectLayout(project).kind !== 'aster') {
    return new Map()
  }
  try {
    const file = checkCacheFile(project, slug)
    const details = await lstat(file)
    if (!details.isFile() || details.size > MAX_CACHE_BYTES) {
      return new Map()
    }
    const stored = JSON.parse(await readFile(file, 'utf8'))
    if (stored?.rules !== rules || stored.host !== os.hostname() || !stored.entries) {
      return new Map()
    }
    return new Map(
      Object.entries(stored.entries).map(([id, entry]) => [id, { ...entry, checkedAt: 0 }])
    )
  } catch {
    return new Map()
  }
}

/** The cache of one Experiment's checks, loaded once per process. */
export async function openCheckCache(project, slug, rules) {
  const key = `${project}\0${slug}`
  let cache = caches.get(key)
  if (!cache || cache.rules !== rules) {
    cache = { project, slug, rules, entries: readStored(project, slug, rules), dirty: false }
    caches.set(key, cache)
  }
  if (cache.entries instanceof Promise) {
    cache.entries = await cache.entries
  }
  return cache
}

async function fileSignature(target) {
  const details = await lstat(target).catch(() => null)
  return details?.isFile() && !details.isSymbolicLink() ? signatureOf(details) : MISSING
}

/** The stat signatures of the files a Run's checks read; run.json's from the Run index. */
export async function inputSignatures(project, run) {
  const [manifest, metrics, log, config, outputs] = await Promise.all([
    indexedRecord(project, run.paths.manifest, MAX_MANIFEST_BYTES)?.signature ??
      fileSignature(run.paths.manifest),
    fileSignature(run.paths.metrics),
    fileSignature(run.paths.log),
    fileSignature(run.paths.config),
    fileSignature(runOutputsPath(run.paths.run))
  ])
  return { manifest, metrics, log, config, outputs }
}

/**
 * `inputSignatures`, remembered in the cache. `reuseWithinMs` lets a finished Run skip the stats
 * for that long after its last check in this process (polls, organizing on every Run end); 0
 * stats every file.
 */
export async function runInputs(cache, run, { now = Date.now(), reuseWithinMs = 0 } = {}) {
  const entry = cache.entries.get(run.id)
  if (
    entry?.inputs &&
    reuseWithinMs > 0 &&
    entry.terminal &&
    TERMINAL_STATES.has(run.state) &&
    now - entry.checkedAt < reuseWithinMs
  ) {
    return entry.inputs
  }
  const inputs = await inputSignatures(cache.project, run)
  cache.entries.set(run.id, {
    ...entry,
    inputs,
    checkedAt: now,
    terminal: TERMINAL_STATES.has(run.state)
  })
  return inputs
}

/** A stored result of `part` (own, compare, seed) for the Run when its key still matches. */
export function cachedPart(cache, runId, part, key) {
  const stored = cache.entries.get(runId)?.[part]
  return stored && stored.key === key ? stored.value : undefined
}

export function storePart(cache, runId, part, key, value) {
  const entry = cache.entries.get(runId) ?? { checkedAt: 0 }
  cache.entries.set(runId, { ...entry, [part]: { key, value } })
  cache.dirty = true
}

/** Saves the cache (CLI only) without the Runs the last full check did not see. */
export async function saveCheckCache(cache, seenRunIds) {
  if (seenRunIds) {
    for (const id of cache.entries.keys()) {
      if (!seenRunIds.has(id)) {
        cache.entries.delete(id)
        cache.dirty = true
      }
    }
  }
  if (!persistent || !cache.dirty || projectLayout(cache.project).kind !== 'aster') {
    return
  }
  cache.dirty = false
  const entries = {}
  for (const [id, entry] of cache.entries) {
    entries[id] = { ...entry, checkedAt: undefined }
  }
  const text = JSON.stringify({ rules: cache.rules, host: os.hostname(), entries })
  if (Buffer.byteLength(text) > MAX_CACHE_BYTES) {
    return
  }
  const file = checkCacheFile(cache.project, cache.slug)
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(temporary, text, { flag: 'wx' })
    await rename(temporary, file)
  } catch {
    await unlink(temporary).catch(() => {})
  }
}

/** Test seam: forgets every in-memory cache. */
export function resetCheckCachesForTests() {
  caches.clear()
}
