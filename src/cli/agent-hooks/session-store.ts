import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import {
  isRecord,
  type LaunchRecord,
  type RepeatState,
  type ScopeState,
  type SessionState
} from './hook-types'

const LOCK_WAIT_MS = 150
const LOCK_STALE_MS = 3000
const SESSION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

/** Where per-session memory and saved outputs live: a cache folder, never the project. */
export function resolveStateRoot(env: Readonly<Record<string, string | undefined>>): string | null {
  if (env.ASTER_AGENT_HOOK_STATE_DIR) {
    return env.ASTER_AGENT_HOOK_STATE_DIR
  }
  const cache = env.XDG_CACHE_HOME || (env.HOME ? join(env.HOME, '.cache') : null)
  return cache ? join(cache, 'aster', 'agent-hooks') : null
}

/** Session ids are UUIDs; anything else is reduced to a safe folder name. */
export function sessionFolderName(sessionId: string): string {
  return sessionId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 96) || 'unknown'
}

export function emptyScope(): ScopeState {
  return {
    reads: {},
    pendingRereads: {},
    rereadNotices: {},
    failures: {},
    references: {}
  }
}

export function emptySession(now: number): SessionState {
  return { v: 1, scopes: {}, updatedAt: now }
}

function objectField<T>(value: unknown): Record<string, T> {
  // Why no per-entry validation: the file is ours; a torn one parses as empty below.
  return isRecord(value) ? Object.assign(Object.create(null), value) : {}
}

function parseRepeats(value: unknown): RepeatState | undefined {
  if (!isRecord(value) || !Array.isArray(value.history)) {
    return undefined
  }
  const count = (entry: unknown) =>
    isRecord(entry) && typeof entry.key === 'string' && typeof entry.count === 'number'
      ? { key: entry.key, count: entry.count }
      : undefined
  const streak = count(value.streak)
  const replay = count(value.replay)
  return {
    history: value.history.filter((entry): entry is string => typeof entry === 'string'),
    ...(streak ? { streak } : {}),
    ...(replay ? { replay } : {}),
    ...(typeof value.cycleNoted === 'number' ? { cycleNoted: value.cycleNoted } : {})
  }
}

function parseLaunches(value: unknown): LaunchRecord[] {
  return Array.isArray(value)
    ? value.flatMap((entry): LaunchRecord[] =>
        isRecord(entry) && typeof entry.at === 'string' && typeof entry.command === 'string'
          ? [{ at: entry.at, command: entry.command }]
          : []
      )
    : []
}

function parseSession(text: string, now: number): SessionState {
  const raw: unknown = JSON.parse(text)
  if (!isRecord(raw) || raw.v !== 1 || !isRecord(raw.scopes)) {
    return emptySession(now)
  }
  const scopes: Record<string, ScopeState> = {}
  for (const [id, value] of Object.entries(raw.scopes)) {
    const scope = isRecord(value) ? value : {}
    const repeats = parseRepeats(scope.repeats)
    scopes[id] = {
      reads: objectField(scope.reads),
      pendingRereads: objectField(scope.pendingRereads),
      rereadNotices: objectField(scope.rereadNotices),
      failures: objectField(scope.failures),
      references: objectField(scope.references),
      ...(repeats ? { repeats } : {}),
      ...(isRecord(scope.turn) &&
      typeof scope.turn.at === 'number' &&
      typeof scope.turn.bodies === 'number' &&
      typeof scope.turn.chars === 'number'
        ? { turn: { at: scope.turn.at, bodies: scope.turn.bodies, chars: scope.turn.chars } }
        : {})
    }
  }
  const lastPrompt = isRecord(raw.lastPrompt) ? raw.lastPrompt : undefined
  const memoryShown = Array.isArray(raw.memoryShown)
    ? raw.memoryShown.filter((id): id is string => typeof id === 'string').slice(-200)
    : undefined
  return {
    v: 1,
    scopes,
    ...(typeof raw.epoch === 'number' ? { epoch: raw.epoch } : {}),
    ...(memoryShown ? { memoryShown } : {}),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
    ...(isRecord(raw.denials) ? { denials: objectField(raw.denials) } : {}),
    ...(Array.isArray(raw.launches) ? { launches: parseLaunches(raw.launches) } : {}),
    ...(typeof raw.registeredRuns === 'number' ? { registeredRuns: raw.registeredRuns } : {}),
    ...(typeof raw.flaggedLaunches === 'number' ? { flaggedLaunches: raw.flaggedLaunches } : {}),
    ...(isRecord(raw.watches) ? { watches: objectField(raw.watches) } : {}),
    ...(lastPrompt && typeof lastPrompt.text === 'string' && typeof lastPrompt.at === 'number'
      ? { lastPrompt: { text: lastPrompt.text, at: lastPrompt.at } }
      : {})
  }
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/** A mkdir lock, so parallel tool calls of one session do not lose each other's updates. */
function acquireLock(lockPath: string, now: () => number): boolean {
  const start = now()
  for (;;) {
    try {
      mkdirSync(lockPath)
      return true
    } catch {
      try {
        if (now() - statSync(lockPath).mtimeMs > LOCK_STALE_MS) {
          rmdirSync(lockPath)
          continue
        }
      } catch {
        continue
      }
      if (now() - start > LOCK_WAIT_MS) {
        return false
      }
      sleepSync(4)
    }
  }
}

export type SessionHandle = {
  state: SessionState
  dir: string | null
  /** Writes the state back when the lock was held; a contended call stays read-only. */
  save(): void
  release(): void
}

export function openSession(
  root: string | null,
  sessionId: string,
  now: () => number
): SessionHandle {
  if (!root) {
    return { state: emptySession(now()), dir: null, save: () => {}, release: () => {} }
  }
  const dir = join(root, 'sessions', sessionFolderName(sessionId))
  const file = join(dir, 'state.json')
  const lockPath = `${file}.lock`
  let locked = false
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    locked = acquireLock(lockPath, now)
  } catch {
    return { state: emptySession(now()), dir: null, save: () => {}, release: () => {} }
  }
  let state: SessionState
  try {
    state = parseSession(readFileSync(file, 'utf8'), now())
  } catch {
    state = emptySession(now())
  }
  return {
    state,
    dir,
    save() {
      if (!locked) {
        return
      }
      state.updatedAt = now()
      const temp = `${file}.${process.pid}.tmp`
      try {
        writeFileSync(temp, JSON.stringify(state), { mode: 0o600 })
        renameSync(temp, file)
      } catch {
        rmSync(temp, { force: true })
      }
    },
    release() {
      if (locked) {
        locked = false
        rmSync(lockPath, { recursive: true, force: true })
      }
    }
  }
}

export function scopeOf(state: SessionState, scopeId: string): ScopeState {
  const existing = state.scopes[scopeId]
  if (existing) {
    return existing
  }
  const created = emptyScope()
  state.scopes[scopeId] = created
  return created
}

/** Drops session folders untouched for a week; run on session start only. */
export function pruneSessions(root: string | null, now: number): void {
  if (!root) {
    return
  }
  const sessions = join(root, 'sessions')
  let names: string[]
  try {
    names = readdirSync(sessions)
  } catch {
    return
  }
  for (const name of names) {
    const dir = join(sessions, name)
    try {
      if (now - statSync(dir).mtimeMs > SESSION_RETENTION_MS) {
        rmSync(dir, { recursive: true, force: true })
      }
    } catch {
      // Best effort: a folder another hook is writing stays until next time.
    }
  }
}
