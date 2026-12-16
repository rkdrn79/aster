import { normalizeRelativePath } from '@/lib/path'
import type { RuntimeFileOperationArgs } from './runtime-file-client-types'
import { getRelativePathInsideWorktree, withSshMutationExpectation } from './runtime-file-routing'
import { callRuntimeFileMutation } from './runtime-file-mutation-rpc'
import { toRuntimeWorktreeSelector } from './runtime-worktree-selector'

export type RuntimeTrashedItem = {
  /** Where it was, project-relative. */
  originalRelativePath: string
  /** Where it is now, under the project's trash folder, project-relative. */
  trashedRelativePath: string
}

function environmentTarget(context: RuntimeFileOperationArgs) {
  const target = context.target
  if (target.kind !== 'environment' || !context.worktreeId) {
    throw new Error('Only a paired server keeps a project trash.')
  }
  return { target, worktree: toRuntimeWorktreeSelector(context.worktreeId) }
}

/** Moves a server's file or folder under the project trash instead of deleting it. */
export async function trashRuntimePath(
  context: RuntimeFileOperationArgs,
  targetPath: string
): Promise<RuntimeTrashedItem> {
  const { target, worktree } = environmentTarget(context)
  const original = getRelativePathInsideWorktree(context.worktreePath, targetPath)
  if (original === null) {
    throw new Error('Remote file is outside the owning runtime worktree')
  }
  const originalRelativePath = normalizeRelativePath(original)
  const result = await callRuntimeFileMutation<{ trashedRelativePath: string }>(
    target,
    'files.trash',
    withSshMutationExpectation(context, { worktree, relativePath: originalRelativePath }),
    30_000
  )
  return { originalRelativePath, trashedRelativePath: result.trashedRelativePath }
}

/** Moves a trashed item back; the host refuses when something is at the original path now. */
export async function untrashRuntimePath(
  context: RuntimeFileOperationArgs,
  item: RuntimeTrashedItem
): Promise<void> {
  const { target, worktree } = environmentTarget(context)
  await callRuntimeFileMutation(
    target,
    'files.rename',
    withSshMutationExpectation(context, {
      worktree,
      oldRelativePath: item.trashedRelativePath,
      newRelativePath: item.originalRelativePath
    }),
    30_000
  )
}
