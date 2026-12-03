import { createHash } from 'node:crypto'
import { lstat, mkdir, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJsonlLinesFromOffset } from '../usage/jsonl-line-offsets'
import { writePluginFileAtomically } from '../plugins/plugin-atomic-file-write'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'
import { isENOENT } from '../ipc/filesystem-path-containment'
import { field } from './research-token-steps'
import { consumeTranscriptLine } from './research-token-transcript'
import { createTranscriptState, type TranscriptState } from './research-token-transcript-state'

/**
 * The token ledger's parse cache: per Claude Code project folder, each transcript's byte cursor and
 * the aggregates read so far, so a read only parses what was appended since the last one. Lives in
 * the host's user-data folder (orcad's on a server), never in the project.
 */

const CACHE_VERSION = 1
const MAX_TRANSCRIPT_FILES = 5000
const CHECK_EVERY_LINES = 128

export type TranscriptParseBudget = {
  /** Epoch ms after which parsing stops at the next line boundary. */
  deadline: number
  /** Bytes still allowed to be parsed in this read. */
  bytesLeft: number
}

type CachedTranscript = {
  ino: number
  size: number
  offset: number
  state: TranscriptState
}

type LedgerCache = {
  version: typeof CACHE_VERSION
  dir: string
  files: Record<string, CachedTranscript>
}

export type ScannedTranscript = {
  /** Path relative to the project folder, `/`-separated. */
  key: string
  size: number
  state: TranscriptState
}

export type TranscriptDirScan = {
  dir: string
  transcripts: ScannedTranscript[]
  bytes: number
  /** Bytes not parsed yet because the budget ran out. */
  pendingBytes: number
}

type TranscriptFile = { key: string; path: string; subagent: boolean; sessionHint: string | null }

export function tokenLedgerCacheRoot(): string {
  return join(getCanonicalUserDataPath(), 'research', 'token-ledger')
}

/** A session's `<id>.jsonl`, its `<id>/subagents/agent-*.jsonl`, and older top-level `agent-*.jsonl`. */
async function listTranscriptFiles(dir: string): Promise<TranscriptFile[]> {
  const files: TranscriptFile[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (files.length >= MAX_TRANSCRIPT_FILES) {
      break
    }
    if (entry.isFile() && entry.name.endsWith('.jsonl')) {
      const subagent = entry.name.startsWith('agent-')
      files.push({
        key: entry.name,
        path: join(dir, entry.name),
        subagent,
        sessionHint: subagent ? null : entry.name.slice(0, -'.jsonl'.length)
      })
      continue
    }
    if (!entry.isDirectory()) {
      continue
    }
    let names: string[]
    try {
      names = await readdir(join(dir, entry.name, 'subagents'))
    } catch {
      continue
    }
    for (const name of names) {
      if (name.endsWith('.jsonl') && files.length < MAX_TRANSCRIPT_FILES) {
        files.push({
          key: `${entry.name}/subagents/${name}`,
          path: join(dir, entry.name, 'subagents', name),
          subagent: true,
          sessionHint: entry.name
        })
      }
    }
  }
  return files.sort((left, right) => left.key.localeCompare(right.key))
}

function cachePath(cacheRoot: string, dir: string): string {
  return join(cacheRoot, `${createHash('sha256').update(dir).digest('hex').slice(0, 32)}.json`)
}

async function readLedgerCache(path: string, dir: string): Promise<LedgerCache> {
  const empty: LedgerCache = { version: CACHE_VERSION, dir, files: {} }
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if (isENOENT(error)) {
      return empty
    }
    throw error
  }
  try {
    const parsed: unknown = JSON.parse(text)
    // Why start over: a cache from another parser version or folder would mix incompatible sums.
    return isLedgerCache(parsed, dir) ? parsed : empty
  } catch {
    return empty
  }
}

/** Only this process writes the cache, so a matching version and folder vouch for the rest. */
function isLedgerCache(value: unknown, dir: string): value is LedgerCache {
  const files = field(value, 'files')
  return (
    field(value, 'version') === CACHE_VERSION &&
    field(value, 'dir') === dir &&
    typeof files === 'object' &&
    files !== null
  )
}

async function parseTranscript(
  file: TranscriptFile,
  entry: CachedTranscript,
  budget: TranscriptParseBudget,
  claim: (key: string) => boolean
): Promise<boolean> {
  const start = entry.offset
  let lines = 0
  for await (const { line, endOffset, terminated } of readJsonlLinesFromOffset(file.path, start)) {
    // Why: a line without its newline may still be being written; the next read takes it whole.
    if (!terminated || endOffset > entry.size) {
      break
    }
    consumeTranscriptLine(entry.state, line, claim)
    entry.offset = endOffset
    lines += 1
    if (
      lines % CHECK_EVERY_LINES === 0 &&
      (Date.now() > budget.deadline || entry.offset - start > budget.bytesLeft)
    ) {
      break
    }
  }
  budget.bytesLeft -= entry.offset - start
  return entry.offset >= entry.size
}

const scansInFlight = new Map<string, Promise<unknown>>()

/** One read of a folder at a time; a second caller waits and then reads the fresh cache. */
function serialized<T>(key: string, work: () => Promise<T>): Promise<T> {
  const previous = scansInFlight.get(key) ?? Promise.resolve()
  const next = previous.then(work, work)
  const settled = next.then(
    () => undefined,
    () => undefined
  )
  scansInFlight.set(key, settled)
  void settled.then(() => {
    if (scansInFlight.get(key) === settled) {
      scansInFlight.delete(key)
    }
  })
  return next
}

/**
 * Parses what was appended to each transcript in a Claude Code project folder since the cached
 * cursor, within `budget`, and returns every transcript's aggregates.
 */
export function scanTranscriptDir(
  dir: string,
  budget: TranscriptParseBudget,
  cacheRoot = tokenLedgerCacheRoot()
): Promise<TranscriptDirScan> {
  const path = cachePath(cacheRoot, dir)
  return serialized(path, async () => {
    const cache = await readLedgerCache(path, dir)
    const files = await listTranscriptFiles(dir)
    const owners = new Map<string, string>()
    for (const [key, entry] of Object.entries(cache.files)) {
      for (const owned of entry.state.owned) {
        owners.set(owned, key)
      }
    }
    const release = (key: string): void => {
      for (const owned of cache.files[key]?.state.owned ?? []) {
        if (owners.get(owned) === key) {
          owners.delete(owned)
        }
      }
    }
    const present = new Set(files.map((file) => file.key))
    let changed = false
    for (const key of Object.keys(cache.files)) {
      if (!present.has(key)) {
        release(key)
        delete cache.files[key]
        changed = true
      }
    }
    const transcripts: ScannedTranscript[] = []
    let bytes = 0
    let pendingBytes = 0
    for (const file of files) {
      let info: Awaited<ReturnType<typeof lstat>>
      try {
        info = await lstat(file.path)
      } catch {
        continue
      }
      if (!info.isFile()) {
        continue
      }
      bytes += info.size
      let entry = cache.files[file.key]
      if (!entry || entry.ino !== info.ino || info.size < entry.offset) {
        // A new, replaced or truncated transcript is read again from its start.
        release(file.key)
        entry = {
          ino: info.ino,
          size: info.size,
          offset: 0,
          state: createTranscriptState({ sessionId: file.sessionHint, subagent: file.subagent })
        }
        cache.files[file.key] = entry
        changed = true
      }
      entry.size = info.size
      if (entry.offset < info.size && Date.now() <= budget.deadline && budget.bytesLeft > 0) {
        const state = entry.state
        const claim = (owned: string): boolean => {
          const owner = owners.get(owned)
          if (owner === undefined) {
            owners.set(owned, file.key)
            state.owned.push(owned)
            return true
          }
          return owner === file.key
        }
        try {
          await parseTranscript(file, entry, budget, claim)
        } catch {
          // Unreadable right now (removed mid-read, permissions); counted as pending.
        }
        changed = true
      }
      pendingBytes += Math.max(0, info.size - entry.offset)
      transcripts.push({ key: file.key, size: info.size, state: entry.state })
    }
    if (changed) {
      await mkdir(cacheRoot, { recursive: true })
      await writePluginFileAtomically(path, JSON.stringify(cache))
    }
    return { dir, transcripts, bytes, pendingBytes }
  })
}
