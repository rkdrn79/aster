import { readdir, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { HarnessError } from './research-harness-error.mjs'
import { memoryPaths } from './research-layout.mjs'
import { lifecycleOf, MEMORY_SCHEMA, MEMORY_TYPES } from './research-memory-model.mjs'

// The read side of reviewed memory: what is stored, listed and shown. Nothing here writes.

const MEMORY_ID = /^mem-[1-9]\d{0,8}$/u

export function memoryId(value) {
  if (typeof value !== 'string' || !MEMORY_ID.test(value)) {
    throw new HarnessError('invalid_argument', 'A memory ID looks like mem-12')
  }
  return value
}

function isStoredRecord(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    value.schema === MEMORY_SCHEMA &&
    MEMORY_ID.test(value.id ?? '') &&
    MEMORY_TYPES.includes(value.type) &&
    typeof value.summary === 'string'
  )
}

export async function readFolder(directory) {
  let names
  try {
    names = await readdir(directory)
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return []
    }
    throw error
  }
  const records = []
  for (const name of names.sort()) {
    if (!name.endsWith('.json')) {
      continue
    }
    try {
      const parsed = JSON.parse(await readFile(path.join(directory, name), 'utf8'))
      if (isStoredRecord(parsed)) {
        records.push(parsed)
      }
    } catch {
      // A hand-edited or torn file is skipped, not fatal.
    }
  }
  return records
}

export async function readMemoryFolders(project) {
  const paths = memoryPaths(project)
  const [candidates, records, history] = await Promise.all([
    readFolder(paths.candidates),
    readFolder(paths.records),
    readFolder(paths.history)
  ])
  return { paths, candidates, records, history }
}

/**
 * Records for a list. `view` is `current` (waiting and approved), `pending`, `deferred`,
 * `approved`, `rejected`, `history` (everything that left the active set) or `all`.
 */
export async function listMemory(
  projectPath,
  { view = 'current', type = null, now = new Date() } = {}
) {
  const project = await realpath(projectPath)
  const folders = await readMemoryFolders(project)
  const live = folders.records
    .filter((record) => lifecycleOf(record, now) !== 'archived')
    .map((record) => ({ ...record, lifecycle: lifecycleOf(record, now) }))
  const newest = (field) => (left, right) =>
    Date.parse(right[field] ?? '') - Date.parse(left[field] ?? '') ||
    left.id.localeCompare(right.id)
  const waiting = folders.candidates.slice().sort(newest('createdAt'))
  const approved = live.sort(newest('updatedAt'))
  const history = folders.history
    .slice()
    .sort((left, right) => Date.parse(right.retired?.at ?? '') - Date.parse(left.retired?.at ?? ''))
  const views = {
    current: [...waiting, ...approved],
    pending: waiting.filter((record) => record.state === 'pending'),
    deferred: waiting.filter((record) => record.state === 'deferred'),
    approved,
    rejected: history.filter((record) => record.state === 'rejected'),
    history,
    all: [...waiting, ...approved, ...history]
  }
  if (!(view in views)) {
    throw new HarnessError(
      'invalid_argument',
      `State must be one of: ${Object.keys(views).join(', ')}`
    )
  }
  return {
    view,
    records: views[view].filter((record) => !type || record.type === type),
    counts: {
      pending: views.pending.length,
      deferred: views.deferred.length,
      approved: approved.length,
      history: history.length
    }
  }
}

/** The candidate or approved record `id`, with the folder it is in; null when it is in history or absent. */
export function findIn(folders, id) {
  const candidate = folders.candidates.find((record) => record.id === id)
  if (candidate) {
    return { record: candidate, folder: 'candidates' }
  }
  const approved = folders.records.find((record) => record.id === id)
  return approved ? { record: approved, folder: 'records' } : null
}

/** One memory and every earlier revision of it. */
export async function showMemory(projectPath, id, { now = new Date() } = {}) {
  const project = await realpath(projectPath)
  memoryId(id)
  const folders = await readMemoryFolders(project)
  const found = findIn(folders, id)
  const revisions = folders.history
    .filter((record) => record.id === id)
    .sort((left, right) => right.revision - left.revision)
  const current = found?.record ?? revisions[0] ?? null
  if (!current) {
    throw new HarnessError('not_found', `No memory ${id}`)
  }
  return {
    record: found ? { ...current, lifecycle: lifecycleOf(current, now) } : current,
    location: found ? found.folder : 'history',
    revisions: found ? revisions : revisions.slice(1)
  }
}
