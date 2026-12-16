import { randomUUID } from 'node:crypto'
import { cp, lstat, mkdir, readdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'

// The OS Trash cannot be read back from here (macOS keeps ~/.Trash behind a permission an app does
// not have), so a delete that should be undoable keeps a copy of a small item first. A big one goes
// to the Trash alone, and the person restores it from there.

/** An item over this many bytes, or entries, is trashed without a copy. */
export const DELETE_UNDO_MAX_BYTES = 25 * 1024 * 1024
export const DELETE_UNDO_MAX_ENTRIES = 2000
/** Copies kept at once; the oldest go first. */
const DELETE_UNDO_MAX_KEPT = 20
const DELETE_UNDO_MAX_TOTAL_BYTES = 200 * 1024 * 1024

type Snapshot = { originalPath: string; copyPath: string; bytes: number }

export type DeleteUndoSnapshots = {
  /** A token for the copy, or null when the item is too big to copy (or could not be). */
  capture(targetPath: string): Promise<string | null>
  /** Puts the copy back where the item was; refuses when something is there now. */
  restore(token: string): Promise<{ restoredPath: string }>
  discard(token: string): Promise<void>
}

/** Bytes and entries under a path, stopping once either cap is passed. */
async function measure(path: string): Promise<{ bytes: number; entries: number } | null> {
  let bytes = 0
  let entries = 0
  const visit = async (current: string): Promise<boolean> => {
    const stats = await lstat(current)
    entries += 1
    bytes += stats.size
    if (bytes > DELETE_UNDO_MAX_BYTES || entries > DELETE_UNDO_MAX_ENTRIES) {
      return false
    }
    if (stats.isDirectory()) {
      for (const name of await readdir(current)) {
        if (!(await visit(join(current, name)))) {
          return false
        }
      }
    }
    return true
  }
  return (await visit(path)) ? { bytes, entries } : null
}

export function createDeleteUndoSnapshots(folder: string): DeleteUndoSnapshots {
  const kept = new Map<string, Snapshot>()
  const ready = rm(folder, { recursive: true, force: true }).catch(() => undefined)

  const discard = async (token: string): Promise<void> => {
    const snapshot = kept.get(token)
    if (snapshot) {
      kept.delete(token)
      await rm(dirname(snapshot.copyPath), { recursive: true, force: true }).catch(() => undefined)
    }
  }
  const evict = async (): Promise<void> => {
    let total = 0
    for (const snapshot of kept.values()) {
      total += snapshot.bytes
    }
    for (const token of kept.keys()) {
      if (kept.size <= DELETE_UNDO_MAX_KEPT && total <= DELETE_UNDO_MAX_TOTAL_BYTES) {
        return
      }
      total -= kept.get(token)?.bytes ?? 0
      await discard(token)
    }
  }

  return {
    async capture(targetPath) {
      await ready
      const size = await measure(targetPath).catch(() => null)
      if (!size) {
        return null
      }
      const token = randomUUID()
      const copyPath = join(folder, token, 'item')
      try {
        await mkdir(dirname(copyPath), { recursive: true })
        await cp(targetPath, copyPath, {
          recursive: true,
          verbatimSymlinks: true,
          preserveTimestamps: true,
          errorOnExist: true,
          force: false
        })
      } catch {
        await rm(dirname(copyPath), { recursive: true, force: true }).catch(() => undefined)
        return null
      }
      kept.set(token, { originalPath: targetPath, copyPath, bytes: size.bytes })
      await evict()
      return kept.has(token) ? token : null
    },
    async restore(token) {
      const snapshot = kept.get(token)
      if (!snapshot) {
        throw new Error('The copy kept for Undo is gone.')
      }
      const present = await lstat(snapshot.originalPath).then(
        () => true,
        () => false
      )
      if (present) {
        throw new Error('Something is already at the original path, so it was not put back.')
      }
      await mkdir(dirname(snapshot.originalPath), { recursive: true })
      await cp(snapshot.copyPath, snapshot.originalPath, {
        recursive: true,
        verbatimSymlinks: true,
        preserveTimestamps: true,
        errorOnExist: true,
        force: false
      })
      await discard(token)
      return { restoredPath: snapshot.originalPath }
    },
    discard
  }
}
