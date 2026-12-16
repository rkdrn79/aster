import { joinPath } from '@/lib/path'
import { readRuntimeFileContent } from '@/runtime/runtime-file-read-client'
import { writeRuntimeFile } from '@/runtime/runtime-file-mutation-client'
import { assertFileWriteApplied } from '../../../../../../shared/file-write-disk-precondition'
import type { GitStatusEntry } from '../../../../../../shared/git-status-types'
import type { RuntimeClientTarget } from '../../../../../../shared/runtime-client-target'

// A bigger text file is not kept in memory for an undo: it asks first, as discarding always did.
const MAX_UNDO_BYTES = 1_000_000

/** A modified tracked file, unstaged: discarding it only drops edits that can be put back. */
export function discardCanBeUndone(entry: Pick<GitStatusEntry, 'area' | 'status'>): boolean {
  return entry.area === 'unstaged' && entry.status === 'modified'
}

type DiscardFile = {
  target: RuntimeClientTarget
  worktreeId: string
  worktreePath: string
  connectionId?: string
  relativePath: string
}

async function readText(file: DiscardFile): Promise<string | null> {
  try {
    const read = await readRuntimeFileContent({
      target: file.target,
      filePath: joinPath(file.worktreePath, file.relativePath),
      relativePath: file.relativePath,
      worktreeId: file.worktreeId,
      connectionId: file.connectionId
    })
    return read.isBinary || read.content.length > MAX_UNDO_BYTES ? null : read.content
  } catch {
    return null
  }
}

/** What the file holds right now, or null when it is binary, big or unreadable (then no undo). */
export function readDiscardSnapshot(file: DiscardFile): Promise<string | null> {
  return readText(file)
}

/**
 * Puts the discarded edits back. `contentAfterDiscard` is what the file held right after the
 * discard: if it holds anything else now, someone edited it since and the edits are not restored.
 */
export async function restoreDiscardSnapshot(
  file: DiscardFile,
  snapshot: string,
  contentAfterDiscard: string | null
): Promise<'restored' | 'changed'> {
  if ((await readText(file)) !== contentAfterDiscard) {
    return 'changed'
  }
  assertFileWriteApplied(
    await writeRuntimeFile(
      {
        target: file.target,
        worktreeId: file.worktreeId,
        worktreePath: file.worktreePath,
        connectionId: file.connectionId
      },
      joinPath(file.worktreePath, file.relativePath),
      snapshot
    )
  )
  return 'restored'
}
