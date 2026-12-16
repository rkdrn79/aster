import { useMemo } from 'react'
import { toWorktreeRelativePath } from '@/lib/terminal-links'
import { useAppStore } from '../../store'
import { openDetectedFilePath } from '@/components/terminal-pane/terminal-file-open-routing'
import {
  researchHubShowsWorkspace,
  openResearchSidebarPanel
} from '@/features/research/research-file-open'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/worktree-runtime-owner'
import type { RuntimeFileOperationArgs } from '@/runtime/runtime-file-client-types'
import { nativeChatFileOpenDeps } from './native-chat-link-target-actions'

export type NativeChatHubChangedFiles = {
  /** Opens the file's diff in the hub's Editor panel. */
  openFile: (path: string) => void
  /** Shows the hub's Changes panel. */
  openChanges: () => void
  /** The path as the project shows it: inside the project folder, relative to it. */
  displayPath: (path: string) => string
}

/** A path as the agent wrote it, made absolute inside the workspace. */
export function nativeChatChangedFileAbsolutePath(path: string, workspacePath: string): string {
  if (/^([/\\]|[A-Za-z]:[\\/])/.test(path)) {
    return path
  }
  const separator = workspacePath.includes('\\') && !workspacePath.includes('/') ? '\\' : '/'
  return `${workspacePath.replace(/[\\/]+$/, '')}${separator}${path.replace(/^\.[\\/]/, '')}`
}

/**
 * What a turn's changed-files summary can do while the Research hub shows this chat's project: open
 * a file's diff beside the chat, or the whole Changes list. Null elsewhere, where the chat keeps
 * its own diff cards.
 */
export function useNativeChatHubChangedFiles(
  runtime: Pick<RuntimeFileOperationArgs, 'worktreeId' | 'worktreePath'> | null | undefined
): NativeChatHubChangedFiles | null {
  const worktreeId = runtime?.worktreeId
  const worktreePath = runtime?.worktreePath
  const shown = useAppStore((state) =>
    worktreeId ? researchHubShowsWorkspace(worktreeId, state) : false
  )
  return useMemo(() => {
    if (!shown || !worktreeId || !worktreePath) {
      return null
    }
    return {
      openFile: (path) => {
        const absolutePath = nativeChatChangedFileAbsolutePath(path, worktreePath)
        openDetectedFilePath(
          absolutePath,
          null,
          null,
          nativeChatFileOpenDeps(
            { absolutePath, line: null, column: null },
            {
              worktreeId,
              worktreePath,
              runtimeEnvironmentId: runtimeEnvironmentIdOrLocalUnlessTwin(
                useAppStore.getState(),
                worktreeId
              )
            },
            true
          )
        )
      },
      openChanges: () => void openResearchSidebarPanel('changes'),
      displayPath: (path) => toWorktreeRelativePath(path, worktreePath) || path
    }
  }, [shown, worktreeId, worktreePath])
}
