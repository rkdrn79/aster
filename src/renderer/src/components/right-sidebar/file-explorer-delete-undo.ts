import { dirname } from '@/lib/path'
import { runtimeEnvironmentSupportsCapability } from '@/runtime/runtime-rpc-client'
import { deleteRuntimePath, writeRuntimeFile } from '@/runtime/runtime-file-mutation-client'
import { readRuntimeFileContent } from '@/runtime/runtime-file-read-client'
import {
  trashRuntimePath,
  untrashRuntimePath,
  type RuntimeTrashedItem
} from '@/runtime/runtime-file-trash-client'
import type { RuntimeFileOperationArgs } from '@/runtime/runtime-file-client-types'
import { FILE_TRASH_RUNTIME_CAPABILITY } from '../../../../shared/file-trash'
import {
  assertFileWriteApplied,
  missingOrIdenticalPrecondition
} from '../../../../shared/file-write-disk-precondition'
import { commitFileExplorerOp } from './fileExplorerUndoRedo'
import type {
  FileExplorerOperationGuard,
  FileExplorerOperationRoute
} from './file-explorer-operation-owner'
import type { TreeNode } from './file-explorer-types'
import { needsRemoteDeleteConfirmation } from './file-explorer-delete-classification'
import { getFileExplorerOperationRoute } from './file-explorer-operation-owner'

/** Where a delete put the item, for the toast: the OS Trash, or the project's own trash on a server. */
export type DeleteDestination = 'trash' | 'project-trash' | 'permanent'

export type DeleteOutcome = {
  destination: DeleteDestination
  /** Undo can put it back (an item over the copy limit goes to the Trash alone). */
  undoable: boolean
}

/** A paired server of this version moves deleted items to its project trash, so they can come back. */
export async function hostKeepsProjectTrash(route: FileExplorerOperationRoute): Promise<boolean> {
  // Why: only the server's own disk has a project trash; a host it reaches over SSH does not.
  if (
    route.target.kind !== 'environment' ||
    route.connectionId ||
    (route.expectedExecutionHostId && route.expectedExecutionHostId !== 'local')
  ) {
    return false
  }
  return runtimeEnvironmentSupportsCapability(
    route.target.environmentId,
    FILE_TRASH_RUNTIME_CAPABILITY
  ).catch(() => false)
}

/** True when deleting this row cannot be taken back, so a batch must confirm before it starts. */
export async function deletesPermanently(node: TreeNode): Promise<boolean> {
  if (!needsRemoteDeleteConfirmation(node)) {
    return false
  }
  const route = getFileExplorerOperationRoute(node.operationOwner ?? { kind: 'unresolved' })
  return !route || !(await hostKeepsProjectTrash(route))
}

type DeleteContext = RuntimeFileOperationArgs & { worktreeId: string | null | undefined }

function withRoute(context: DeleteContext, route: FileExplorerOperationRoute): DeleteContext {
  return { ...context, target: route.target, connectionId: route.connectionId }
}

/**
 * Deletes one explorer row and records how to take it back. A server's item goes to the project
 * trash; a local text file is kept as text; a small local folder or binary is copied first; the
 * rest go to the OS Trash alone. The record is committed only after the delete succeeded.
 */
export async function deleteWithUndo(args: {
  node: TreeNode
  context: DeleteContext
  guard: FileExplorerOperationGuard
  hostTrash: boolean
  refreshDir: (dirPath: string) => Promise<void>
}): Promise<DeleteOutcome> {
  const { node, context, guard, hostTrash, refreshDir } = args
  const parentDir = dirname(node.path)
  const atCurrentRoute = (): DeleteContext => withRoute(context, guard.assertCurrent())

  if (hostTrash) {
    let item: RuntimeTrashedItem = await trashRuntimePath(context, node.path)
    commitFileExplorerOp({
      undo: async () => {
        await untrashRuntimePath(atCurrentRoute(), item)
        await refreshDir(parentDir)
      },
      redo: async () => {
        item = await trashRuntimePath(atCurrentRoute(), node.path)
        await refreshDir(parentDir)
      }
    })
    return { destination: 'project-trash', undoable: true }
  }

  // Why: read a text file's content first so Undo can write it back; commit only once the delete worked.
  let undoContent: string | undefined
  if (!node.isDirectory) {
    try {
      const read = await readRuntimeFileContent({
        target: context.target,
        filePath: node.path,
        relativePath: node.relativePath,
        worktreeId: context.worktreeId ?? undefined,
        connectionId: context.connectionId
      })
      if (!read.isBinary) {
        undoContent = read.content
      }
    } catch {
      // Why: an unreadable file records nothing, so a failed Undo cannot restore stale content.
    }
  }
  const local = context.target.kind === 'local' && !context.connectionId
  // Why: a local folder, binary or unreadable file has no text to keep, so a small one is copied.
  const keepCopy = undoContent === undefined && local
  guard.assertCurrent()
  let { undoToken } = await deleteRuntimePath(context, node.path, node.isDirectory, {
    keepForUndo: keepCopy
  })

  if (undoContent !== undefined) {
    const content = undoContent
    commitFileExplorerOp({
      undo: async () => {
        const current = atCurrentRoute()
        // Why: something may have recreated the path since the delete; undo must not replace it.
        assertFileWriteApplied(
          await writeRuntimeFile(
            current,
            node.path,
            content,
            undefined,
            missingOrIdenticalPrecondition(content)
          )
        )
        await refreshDir(parentDir)
      },
      redo: async () => {
        await deleteRuntimePath(atCurrentRoute(), node.path, node.isDirectory)
        await refreshDir(parentDir)
      }
    })
    return { destination: context.target.kind === 'local' ? 'trash' : 'permanent', undoable: true }
  }
  if (undoToken) {
    commitFileExplorerOp({
      undo: async () => {
        if (!undoToken) {
          throw new Error('The copy kept for Undo is gone.')
        }
        await window.api.fs.undoDeletePath({ undoToken })
        await refreshDir(parentDir)
      },
      redo: async () => {
        undoToken = (
          await deleteRuntimePath(atCurrentRoute(), node.path, node.isDirectory, {
            keepForUndo: true
          })
        ).undoToken
        await refreshDir(parentDir)
      }
    })
    return { destination: 'trash', undoable: true }
  }
  return { destination: local ? 'trash' : 'permanent', undoable: false }
}
