import { mkdir, realpath, unlink } from 'node:fs/promises'
import path from 'node:path'
import { agentIdentityFromEnvironment } from './research-agent-identity.mjs'
import { readCatalogView } from './research-catalog.mjs'
import { readClaimsLedger } from './research-claims.mjs'
import { withFileLock, writeJsonAtomically } from './research-file-transactions.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { existingExperiment } from './research-jsonl-ledger.mjs'
import { memoryPaths } from './research-layout.mjs'
import {
  DUPLICATE_OVERLAP,
  normalizedSummaryKey,
  refuseUnfitSummary,
  refuseUnsafeText,
  summaryOverlap
} from './research-memory-admission.mjs'
import { runIsVerified, sourceRunRefs } from './research-memory-evidence.mjs'
import {
  DAY_MS,
  isHumanGated,
  lifecycleOf,
  MAX_NOTE_CHARS,
  MAX_TAG_CHARS,
  MAX_TAGS,
  MEMORY_ARCHIVE_AFTER_DAYS,
  MEMORY_DECISION_REASONS,
  MEMORY_SCHEMA,
  MEMORY_SCOPE_KINDS,
  MEMORY_SOURCE_KINDS,
  MEMORY_TYPES,
  refreshedAtOf,
  retentionFor
} from './research-memory-model.mjs'
import { findIn, memoryId, readFolder, readMemoryFolders } from './research-memory-read.mjs'
import { resolveRunReference } from './research-run-manifest.mjs'

export { listMemory, memoryId, readMemoryFolders, showMemory } from './research-memory-read.mjs'

// The reviewed memory of a project: candidates wait, records are recalled, history keeps the rest.
// Every write runs under one lock; a record moves by writing its new file before removing the old.

const SERVER_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/u
const TAG = /^[\p{L}\p{N}][\p{L}\p{N}._:-]*$/u

async function withMemoryLock(project, task) {
  const paths = memoryPaths(project)
  await mkdir(paths.root, { recursive: true })
  return withFileLock(paths.lock, () => task(paths))
}

function nextId(folders) {
  let highest = 0
  for (const record of [...folders.candidates, ...folders.records, ...folders.history]) {
    highest = Math.max(highest, Number(record.id.slice(4)))
  }
  return `mem-${highest + 1}`
}

async function save(directory, record) {
  await mkdir(directory, { recursive: true })
  await writeJsonAtomically(path.join(directory, `${record.id}.json`), record)
}

async function remove(directory, id) {
  await unlink(path.join(directory, `${id}.json`)).catch(() => {})
}

async function archive(paths, record, retired, now) {
  const filed = {
    ...record,
    ...(retired.state ? { state: retired.state } : {}),
    ...(retired.supersededBy ? { supersededBy: retired.supersededBy } : {}),
    retired: {
      reason: retired.reason,
      ...(retired.code ? { code: retired.code } : {}),
      at: now.toISOString(),
      by: retired.by ?? 'auto'
    }
  }
  await mkdir(paths.history, { recursive: true })
  await writeJsonAtomically(
    path.join(paths.history, `${record.id}.r${record.revision}.json`),
    filed
  )
  return filed
}

function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) {
    throw new HarnessError('invalid_argument', `${label} must be one of: ${allowed.join(', ')}`)
  }
  return value
}

function cleanTags(value) {
  const tags = []
  for (const raw of Array.isArray(value) ? value : []) {
    const tag = String(raw).trim().toLowerCase()
    if (!tag) {
      continue
    }
    if (tag.length > MAX_TAG_CHARS || !TAG.test(tag)) {
      throw new HarnessError(
        'invalid_argument',
        `A tag is 1-${MAX_TAG_CHARS} letters, digits or . _ : - (got "${tag.slice(0, 40)}")`
      )
    }
    if (!tags.includes(tag)) {
      tags.push(tag)
    }
  }
  if (tags.length > MAX_TAGS) {
    throw new HarnessError('invalid_argument', `Use at most ${MAX_TAGS} tags`)
  }
  refuseUnsafeText(tags.join(' '), 'Tags')
  return tags
}

function splitKindRef(value, fallbackKind) {
  if (value && typeof value === 'object') {
    return { kind: value.kind ?? fallbackKind, ref: value.ref ?? null }
  }
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) {
    return { kind: fallbackKind, ref: null }
  }
  const colon = text.indexOf(':')
  return colon === -1
    ? { kind: text, ref: null }
    : { kind: text.slice(0, colon), ref: text.slice(colon + 1) || null }
}

async function resolveScope(project, input) {
  const { kind, ref } = splitKindRef(input, 'project')
  oneOf(kind, MEMORY_SCOPE_KINDS, 'Scope kind')
  const invalid = (message) => new HarnessError('refused_invalid_scope', message)
  if (kind === 'project') {
    return { kind, ref: null }
  }
  if (!ref) {
    throw invalid(`Scope ${kind} needs a name: --scope ${kind}:<name>`)
  }
  refuseUnsafeText(ref, 'Scope')
  try {
    if (kind === 'experiment') {
      return { kind, ref: await existingExperiment(project, ref) }
    }
    if (kind === 'run') {
      return { kind, ref: (await resolveRunReference(project, ref)).ref }
    }
  } catch (error) {
    throw invalid(
      `${error.message}. Pick the Experiment or Run this is true of, or use project scope.`
    )
  }
  if (!SERVER_REF.test(ref)) {
    throw invalid('A server scope is the host name, like gpu-a')
  }
  return { kind, ref }
}

async function resolveSource(project, input, type, env) {
  const fallback = {
    kind: 'chat',
    ref: env.ORCA_AGENT_SESSION_ID || env.CLAUDE_CODE_SESSION_ID || env.CODEX_THREAD_ID || 'unknown'
  }
  const { kind, ref } = input ? splitKindRef(input, 'chat') : fallback
  const invalid = (message) => new HarnessError('refused_invalid_source', message)
  oneOf(kind, MEMORY_SOURCE_KINDS, 'Source kind')
  if (type === 'claim' && kind !== 'run' && kind !== 'claim') {
    throw invalid(
      'A claim memory cites its evidence: --source run:<experiment>/<run> or claim:<id>'
    )
  }
  if (!ref || ref.length > 80) {
    throw invalid(`Source ${kind} needs a reference of at most 80 characters`)
  }
  refuseUnsafeText(ref, 'Source')
  if (kind === 'run') {
    const resolved = await resolveRunReference(project, ref).catch(() => null)
    if (!resolved) {
      throw invalid(`No Run ${ref}; a Run is <experiment>/<run>`)
    }
    return { kind, ref: resolved.ref }
  }
  if (kind === 'claim') {
    const ledger = await readClaimsLedger(project).catch(() => null)
    if (!(ledger?.claims ?? []).some((claim) => claim.id === ref)) {
      throw invalid(`No claim ${ref} in the claims ledger`)
    }
  }
  return { kind, ref }
}

/** The approved or waiting record that says the same as `summary`, if any. */
function liveTwin(folders, summary, { skipId = null, skipOverlapOf = null } = {}) {
  const key = normalizedSummaryKey(summary)
  return [...folders.records, ...folders.candidates].find((record) => {
    if (record.id === skipId) {
      return false
    }
    const other = normalizedSummaryKey(record.summary)
    return (
      other === key ||
      (record.id !== skipOverlapOf && summaryOverlap(key, other) >= DUPLICATE_OVERLAP)
    )
  })
}

function conflicts(folders, summary, { skipId = null, skipOverlapOf = null } = {}) {
  const twin = liveTwin(folders, summary, { skipId, skipOverlapOf })
  if (twin) {
    return new HarnessError(
      'refused_duplicate',
      `Already remembered as ${twin.id} (${twin.state}). Propose a correction with --replaces ${twin.id} if it changed.`
    )
  }
  const key = normalizedSummaryKey(summary)
  const rejected = folders.history.find(
    (record) => record.state === 'rejected' && normalizedSummaryKey(record.summary) === key
  )
  return rejected
    ? new HarnessError(
        'refused_rejected_before',
        `The person already rejected this as ${rejected.id}. Do not propose it again unless something changed.`
      )
    : null
}

async function supersede(paths, folders, oldId, newId, now) {
  const old = folders.records.find((record) => record.id === oldId)
  if (!old) {
    return null
  }
  await archive(paths, old, { reason: 'superseded', supersededBy: newId }, now)
  await remove(paths.records, oldId)
  return oldId
}

async function curate(paths, now) {
  const folders = {
    candidates: await readFolder(paths.candidates),
    records: await readFolder(paths.records),
    history: []
  }
  const archived = []
  const expired = []
  for (const record of folders.records) {
    if (lifecycleOf(record, now) === 'archived') {
      await archive(paths, record, { reason: 'expired' }, now)
      await remove(paths.records, record.id)
      archived.push(record.id)
    }
  }
  for (const record of folders.candidates) {
    if (now.getTime() - refreshedAtOf(record) >= MEMORY_ARCHIVE_AFTER_DAYS * DAY_MS) {
      await archive(paths, record, { reason: 'expired', state: 'rejected' }, now)
      await remove(paths.candidates, record.id)
      expired.push(record.id)
    }
  }
  const stale = folders.records
    .filter((record) => !archived.includes(record.id) && lifecycleOf(record, now) === 'stale')
    .map((record) => record.id)
  return { archived, expiredCandidates: expired, stale }
}

/** The curator pass: short records not refreshed for 30 days, and candidates left that long, go to history. */
export async function sweepMemory(projectPath, { now = new Date() } = {}) {
  const project = await realpath(projectPath)
  await readCatalogView(project)
  return withMemoryLock(project, (paths) => curate(paths, now))
}

/**
 * An agent's proposal. Lessons, dead ends, server facts and UNVERIFIED assumptions that pass every
 * refusal are approved at once and stay short-lived; claims and decisions wait for the person.
 */
export async function proposeMemory(
  projectPath,
  input,
  { now = new Date(), env = process.env } = {}
) {
  const project = await realpath(projectPath)
  await readCatalogView(project)
  const type = oneOf(input.type, MEMORY_TYPES, 'Type')
  const summary = typeof input.summary === 'string' ? input.summary.trim() : ''
  refuseUnfitSummary(summary, type)
  refuseUnsafeText(summary, 'Summary')
  const tags = cleanTags(input.tags)
  const scope = await resolveScope(project, input.scope)
  const source = await resolveSource(project, input.source, type, env)
  const replaces = input.replaces ? memoryId(input.replaces) : null
  const gated = isHumanGated(type)
  const stamp = now.toISOString()
  let flags = []
  if (gated) {
    const refs = await sourceRunRefs(project, source)
    const checks = await Promise.all(refs.map((ref) => runIsVerified(project, ref)))
    const verified = refs.length > 0 && checks.every(Boolean)
    flags = (refs.length > 0 || type === 'claim') && !verified ? ['run_not_verified'] : []
  }
  return withMemoryLock(project, async (paths) => {
    const swept = await curate(paths, now)
    const folders = await readMemoryFolders(project)
    if (replaces && !folders.records.some((record) => record.id === replaces)) {
      throw new HarnessError(
        'refused_invalid_replaces',
        `${replaces} is not an approved record to replace`
      )
    }
    const duplicate = conflicts(folders, summary, { skipOverlapOf: replaces })
    if (duplicate) {
      throw duplicate
    }
    const record = {
      schema: MEMORY_SCHEMA,
      id: nextId(folders),
      revision: 1,
      type,
      summary,
      tags,
      scope,
      source,
      retention: retentionFor(type),
      state: gated ? 'pending' : 'approved',
      pinned: false,
      replaces,
      supersededBy: null,
      flags,
      createdAt: stamp,
      updatedAt: stamp,
      refreshedAt: gated ? null : stamp,
      proposedBy: agentIdentityFromEnvironment(env),
      decision: gated
        ? null
        : { by: 'auto', decision: 'approved', reason: null, note: null, at: stamp },
      retired: null
    }
    let superseded = null
    if (gated) {
      await save(paths.candidates, record)
    } else {
      await save(paths.records, record)
      superseded = replaces ? await supersede(paths, folders, replaces, record.id, now) : null
    }
    return { record, outcome: record.state, superseded, archived: swept.archived }
  })
}

function missing(id) {
  return new HarnessError('not_found', `No memory ${id} to act on (it may be in history)`)
}

/** The person's decision on a candidate: approve it, reject it, or defer it, with a closed reason. */
export async function decideMemory(
  projectPath,
  { id, decision, reason = null, note = null, by, userWords = null },
  { now = new Date() } = {}
) {
  const project = await realpath(projectPath)
  await readCatalogView(project)
  memoryId(id)
  oneOf(decision, ['approved', 'rejected', 'deferred'], 'Decision')
  if (decision !== 'approved') {
    oneOf(reason, MEMORY_DECISION_REASONS, 'Reason')
  }
  const text = typeof note === 'string' && note.trim() ? note.trim() : null
  if (text && text.length > MAX_NOTE_CHARS) {
    throw new HarnessError('invalid_argument', `A note is at most ${MAX_NOTE_CHARS} characters`)
  }
  return withMemoryLock(project, async (paths) => {
    await curate(paths, now)
    const folders = await readMemoryFolders(project)
    const found = findIn(folders, id)
    if (!found || found.folder !== 'candidates') {
      if (found) {
        throw new HarnessError('already_decided', `${id} is already approved`)
      }
      throw missing(id)
    }
    const stamp = now.toISOString()
    const decided = {
      ...found.record,
      updatedAt: stamp,
      decision: {
        by: by === 'auto' ? 'auto' : 'user',
        decision,
        reason: decision === 'approved' ? null : reason,
        note: text,
        at: stamp,
        userWords
      }
    }
    if (decision === 'deferred') {
      const next = { ...decided, state: 'deferred' }
      await save(paths.candidates, next)
      return { record: next, superseded: null }
    }
    if (decision === 'rejected') {
      const next = { ...decided, state: 'rejected' }
      await archive(paths, next, { reason: 'rejected', by: 'user' }, now)
      await remove(paths.candidates, id)
      return { record: next, superseded: null }
    }
    const next = { ...decided, state: 'approved', refreshedAt: stamp }
    await save(paths.records, next)
    await remove(paths.candidates, id)
    const superseded = next.replaces
      ? await supersede(paths, folders, next.replaces, id, now)
      : null
    return { record: next, superseded }
  })
}

/** The person's edits: a new summary or tags (a new revision), pin or unpin, or "keep" to restart the clock. */
export async function editMemory(
  projectPath,
  { id, summary, tags, pinned, keep = false },
  { now = new Date() } = {}
) {
  const project = await realpath(projectPath)
  await readCatalogView(project)
  memoryId(id)
  if (summary === undefined && tags === undefined && pinned === undefined && !keep) {
    throw new HarnessError('usage', 'Pass a new summary, tags, pin or keep')
  }
  const text = summary === undefined ? undefined : String(summary).trim()
  const nextTags = tags === undefined ? undefined : cleanTags(tags)
  return withMemoryLock(project, async (paths) => {
    await curate(paths, now)
    const folders = await readMemoryFolders(project)
    const found = findIn(folders, id)
    if (!found) {
      throw missing(id)
    }
    const { record, folder } = found
    if (pinned !== undefined && record.state !== 'approved') {
      throw new HarnessError('invalid_argument', 'Only an approved record can be pinned')
    }
    if (text !== undefined && text !== record.summary) {
      refuseUnfitSummary(text, record.type)
      refuseUnsafeText(text, 'Summary')
      const clash = conflicts(folders, text, { skipId: id })
      if (clash) {
        throw clash
      }
    }
    const stamp = now.toISOString()
    const revised = text !== undefined && text !== record.summary
    const next = {
      ...record,
      ...(revised ? { summary: text, revision: record.revision + 1 } : {}),
      ...(nextTags === undefined ? {} : { tags: nextTags }),
      ...(pinned === undefined ? {} : { pinned: Boolean(pinned) }),
      updatedAt: stamp,
      ...(keep || revised ? { refreshedAt: stamp } : {})
    }
    if (revised && folder === 'records') {
      await archive(paths, record, { reason: 'edited', by: 'user' }, now)
    }
    await save(folder === 'records' ? paths.records : paths.candidates, next)
    return { record: next }
  })
}

/** Moves an approved record to history because the person no longer wants it recalled. */
export async function retireMemory(
  projectPath,
  { id, reason = 'operator_request' },
  { now = new Date() } = {}
) {
  const project = await realpath(projectPath)
  await readCatalogView(project)
  memoryId(id)
  oneOf(reason, MEMORY_DECISION_REASONS, 'Reason')
  return withMemoryLock(project, async (paths) => {
    const folders = await readMemoryFolders(project)
    const record = folders.records.find((item) => item.id === id)
    if (!record) {
      throw new HarnessError('not_found', `No approved memory ${id} to retire`)
    }
    const filed = await archive(paths, record, { reason: 'retired', code: reason, by: 'user' }, now)
    await remove(paths.records, id)
    return { record: filed }
  })
}

/**
 * The person's undo of a retire: the retired revision goes back to the approved records as it was
 * (kind, scope, pin and clock unchanged). Only a record whose latest revision the person retired.
 */
export async function restoreMemory(projectPath, { id }) {
  const project = await realpath(projectPath)
  await readCatalogView(project)
  memoryId(id)
  return withMemoryLock(project, async (paths) => {
    const folders = await readMemoryFolders(project)
    if (findIn(folders, id)) {
      throw new HarnessError(
        'already_live',
        `${id} is already back in memory, so there is nothing to restore`
      )
    }
    const latest = folders.history
      .filter((record) => record.id === id)
      .sort((left, right) => right.revision - left.revision)[0]
    if (latest?.retired?.reason !== 'retired' || latest.state !== 'approved') {
      throw new HarnessError(
        'not_found',
        `${id} is no longer a retired record in History, so it cannot be restored`
      )
    }
    const twin = liveTwin(folders, latest.summary, { skipId: id })
    if (twin) {
      throw new HarnessError(
        'refused_duplicate',
        `${twin.id} now says the same thing, so ${id} was not restored`
      )
    }
    const restored = { ...latest, retired: null }
    await save(paths.records, restored)
    await remove(paths.history, `${id}.r${latest.revision}`)
    return { record: restored }
  })
}
