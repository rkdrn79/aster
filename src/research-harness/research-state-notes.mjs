import { mkdir, open, realpath } from 'node:fs/promises'
import path from 'node:path'
import { readCatalogView } from './research-catalog.mjs'
import { withFileLock, writeJsonAtomically } from './research-file-transactions.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { localStatePaths } from './research-layout.mjs'
import { clipped } from './research-state-records.mjs'

/** The sections an agent fills itself; code fills every other section of the brief. */
export const STATE_NOTE_SECTIONS = [
  'goal',
  'assumptions',
  'dead-ends',
  'open-questions',
  'next-step'
]
export const MAX_NOTE_CHARS = 4000

function emptyNotes() {
  return { schemaVersion: 1, sections: {} }
}

/** The agent-filled sections, from the git-ignored sidecar; empty when none were written. */
export async function readStateNotes(projectPath) {
  const project = await realpath(projectPath)
  const target = localStatePaths(project).stateNotes
  const handle = await open(target, 'r').catch(() => null)
  if (!handle) {
    return emptyNotes()
  }
  try {
    const parsed = JSON.parse(await handle.readFile('utf8'))
    const sections = {}
    for (const name of STATE_NOTE_SECTIONS) {
      const note = parsed?.sections?.[name]
      if (note && typeof note.text === 'string' && note.text.trim()) {
        sections[name] = {
          text: clipped(note.text, MAX_NOTE_CHARS),
          updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : null
        }
      }
    }
    return { schemaVersion: 1, sections }
  } catch {
    return emptyNotes()
  } finally {
    await handle.close()
  }
}

/** `state note`: replaces one agent-filled section, or clears it. */
export async function writeStateNote(projectPath, { section, text, clear = false }) {
  const project = await realpath(projectPath)
  await readCatalogView(project)
  if (!STATE_NOTE_SECTIONS.includes(section)) {
    throw new HarnessError(
      'invalid_argument',
      `Section must be one of: ${STATE_NOTE_SECTIONS.join(', ')}`
    )
  }
  const body = typeof text === 'string' ? text.trim() : ''
  if (clear === Boolean(body)) {
    throw new HarnessError('usage', 'Pass exactly one of --text or --clear')
  }
  if (body.length > MAX_NOTE_CHARS) {
    throw new HarnessError(
      'invalid_argument',
      `Note text must contain at most ${MAX_NOTE_CHARS} characters`
    )
  }
  const target = localStatePaths(project).stateNotes
  await mkdir(path.dirname(target), { recursive: true })
  const notes = await withFileLock(`${target}.lock`, async () => {
    const current = await readStateNotes(project)
    const sections = { ...current.sections }
    if (clear) {
      delete sections[section]
    } else {
      sections[section] = { text: body, updatedAt: new Date().toISOString() }
    }
    const next = { schemaVersion: 1, sections }
    await writeJsonAtomically(target, next)
    return next
  })
  return {
    section,
    cleared: clear,
    path: path.relative(project, target).split(path.sep).join('/'),
    notes: notes.sections
  }
}
