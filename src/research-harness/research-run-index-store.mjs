import { randomBytes } from 'node:crypto'
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { localStatePaths, projectLayout } from './research-layout.mjs'

// The Run index on disk (`.aster/local/run-index.json`, git-ignored with the rest of local/), so
// each short-lived CLI process starts from what the last one read and only stats the Runs.
// Entries are keyed by the record's path in the project and carry its stat signature (inode,
// size, mtime, ctime); a reader trusts nothing in it without that stat matching, so concurrent
// writers need no lock: the last whole file wins, and a stale entry only costs one re-read.

export const RUN_INDEX_FILE_VERSION = 1
/** A bigger index is not worth keeping: reading it would cost more than the stats it saves. */
const MAX_INDEX_BYTES = 64 * 1024 * 1024

export function runIndexFile(project) {
  return path.join(localStatePaths(project).root, 'run-index.json')
}

function relativeKey(project, target) {
  const relative = path.relative(project, target)
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative)
    ? relative.split(path.sep).join('/')
    : null
}

function validRecord(record) {
  return (
    record &&
    typeof record.signature === 'string' &&
    Number.isFinite(record.size) &&
    record.read &&
    typeof record.read === 'object' &&
    (record.read.value !== undefined || typeof record.read.error === 'string')
  )
}

/** The records a previous process saved for `project`: `[absolutePath, record][]`, or `[]`. */
export async function loadRunIndexRecords(project) {
  if (projectLayout(project).kind !== 'aster') {
    return []
  }
  const file = runIndexFile(project)
  try {
    const details = await lstat(file)
    if (!details.isFile() || details.size > MAX_INDEX_BYTES) {
      return []
    }
    const stored = JSON.parse(await readFile(file, 'utf8'))
    if (stored?.version !== RUN_INDEX_FILE_VERSION || !stored.records) {
      return []
    }
    return Object.entries(stored.records)
      .filter(([key, record]) => !key.split('/').includes('..') && validRecord(record))
      .map(([key, record]) => [path.join(project, ...key.split('/')), record])
  } catch {
    return []
  }
}

/** Replaces the saved index atomically; any failure leaves the old file (or none) in place. */
export async function saveRunIndexRecords(project, records) {
  if (projectLayout(project).kind !== 'aster') {
    return false
  }
  const entries = {}
  for (const [target, record] of records) {
    const key = relativeKey(project, target)
    if (key) {
      entries[key] = record
    }
  }
  const text = JSON.stringify({ version: RUN_INDEX_FILE_VERSION, records: entries })
  if (Buffer.byteLength(text) > MAX_INDEX_BYTES) {
    return false
  }
  const file = runIndexFile(project)
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(temporary, text, { flag: 'wx' })
    await rename(temporary, file)
    return true
  } catch {
    await unlink(temporary).catch(() => {})
    return false
  }
}
