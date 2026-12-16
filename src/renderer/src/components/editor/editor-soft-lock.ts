import { useMemo, useSyncExternalStore } from 'react'
import type { OpenFile } from '@/store/slices/editor'
import { generatedFileKind, type GeneratedFileKind } from '../../../../shared/generated-files'

// A file the Editor opens read-only but lets the person unlock for this session: a generated file
// (the paper build, Aster's cache) or one past the size guard. The unlock is not saved anywhere, so
// every new session starts locked again.

export type SoftLockReason =
  | { kind: 'generated'; generated: GeneratedFileKind }
  | { kind: 'large'; size: number }

type SoftLockState = {
  unlocked: ReadonlySet<string>
  allowedLarge: ReadonlySet<string>
  largeSizes: ReadonlyMap<string, number>
}

let state: SoftLockState = {
  unlocked: new Set(),
  allowedLarge: new Set(),
  largeSizes: new Map()
}
const listeners = new Set<() => void>()

function update(next: Partial<SoftLockState>): void {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function getState(): SoftLockState {
  return state
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** "Edit anyway": editing is on for this file until the app is closed. */
export function unlockEditorFile(fileId: string): void {
  update({ unlocked: new Set(state.unlocked).add(fileId) })
}

/** "Load anyway": the next read of this file brings it in, past the size guard. */
export function allowLargeEditorFile(fileId: string): void {
  update({ allowedLarge: new Set(state.allowedLarge).add(fileId) })
}

export function isLargeEditorFileAllowed(fileId: string): boolean {
  return state.allowedLarge.has(fileId)
}

/** The loader reports a file it brought in past the guard, so its tab opens read-only. */
export function noteLargeEditorFileLoaded(fileId: string, size: number): void {
  if (state.largeSizes.get(fileId) !== size) {
    update({ largeSizes: new Map(state.largeSizes).set(fileId, size) })
  }
}

export function forgetLargeEditorFile(fileId: string): void {
  if (state.largeSizes.has(fileId)) {
    const next = new Map(state.largeSizes)
    next.delete(fileId)
    update({ largeSizes: next })
  }
}

type SoftLockFile = Pick<OpenFile, 'id' | 'mode' | 'relativePath' | 'filePath'>

/** Why the file is read-only for now, or null when it is editable (or locked for a harder reason). */
export function softLockReason(
  file: SoftLockFile,
  current: SoftLockState = state
): SoftLockReason | null {
  if (file.mode !== 'edit' || current.unlocked.has(file.id)) {
    return null
  }
  const large = current.largeSizes.get(file.id)
  if (large !== undefined) {
    return { kind: 'large', size: large }
  }
  // Why: a path outside the project is the person's own file, not a project's generated one.
  if (file.relativePath === file.filePath) {
    return null
  }
  const generated = generatedFileKind(file.relativePath)
  return generated ? { kind: 'generated', generated } : null
}

export function useSoftLockReason(file: SoftLockFile | null): SoftLockReason | null {
  const snapshot = useSyncExternalStore(subscribe, getState, getState)
  return useMemo(() => (file ? softLockReason(file, snapshot) : null), [file, snapshot])
}

/** The file as the Editor shows it: read-only while soft-locked, otherwise as stored. */
export function useSoftLockedFile(file: OpenFile | null): OpenFile | null {
  const reason = useSoftLockReason(file)
  return useMemo(
    () => (file && reason && file.readOnly !== true ? { ...file, readOnly: true } : file),
    [file, reason]
  )
}
