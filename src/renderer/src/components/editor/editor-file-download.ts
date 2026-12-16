import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { basename } from '@/lib/path'
import { getConnectionIdForFile } from '@/lib/connection-context'
import { getRuntimeTargetForFileOwner } from '@/lib/file-owner-runtime-target'
import { useAppStore } from '@/store'
import type { OpenFile } from '@/store/slices/editor'
import { downloadRemoteFile } from '@/components/right-sidebar/file-explorer-row-file-transfer'

/**
 * Download for an open file: the same save dialog, progress-free chunked read and "Downloaded"
 * toast the Files panel's Download row gives, so a server project's file reaches this computer
 * from the editor too.
 */
export async function downloadOpenFileToComputer(file: OpenFile): Promise<void> {
  const state = useAppStore.getState()
  const target = getRuntimeTargetForFileOwner(state, file.worktreeId, file.runtimeEnvironmentId)
  if (!target) {
    toast.error(
      translate(
        'research.panels.editor.downloadUnresolved',
        "Couldn't tell which machine owns this file. Reopen it and try again."
      )
    )
    return
  }
  await downloadRemoteFile(
    {
      name: basename(file.filePath),
      path: file.filePath,
      relativePath: file.relativePath,
      isDirectory: false,
      depth: 0
    },
    {
      target,
      worktreeId: file.worktreeId,
      worktreePath: state.getKnownWorktreeById(file.worktreeId)?.path ?? null,
      connectionId: getConnectionIdForFile(file.worktreeId, file.filePath) ?? undefined,
      expectedExternalSshTargetId: file.externalSshTargetId
    }
  )
}
