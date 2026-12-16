import { Copy, Download, ExternalLink, FolderTree } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { LocalOnlyMenuHint } from '@/components/local-only-menu-hint'
import { useAppStore } from '@/store'
import type { OpenFile } from '@/store/slices/editor'
import { getConnectionIdFromState } from '@/lib/connection-context'
import { isRevealOrEditorOpenBlocked } from '@/lib/local-path-open-guard'
import {
  getRevealInFileManagerLabel,
  getWorkspaceFileRevealOwner,
  revealInFileManager
} from '@/lib/reveal-in-file-manager'
import { translate } from '@/i18n/i18n'
import { useResearchPanelHost } from '@/features/research/research-panel-host'
import { showFileInResearchFiles } from '@/features/research/research-file-reveal'
import { downloadOpenFileToComputer } from './editor-file-download'

export function EditorFileLocationMenuItems({
  file,
  onCopyPath
}: {
  file: OpenFile
  onCopyPath: () => void
}): React.JSX.Element {
  const revealOwner = useAppStore((state) =>
    getWorkspaceFileRevealOwner(state, file.worktreeId, {
      connectionId: file.externalSshTargetId ?? getConnectionIdFromState(state, file.worktreeId),
      runtimeEnvironmentId: file.runtimeEnvironmentId
    })
  )
  const revealBlocked = isRevealOrEditorOpenBlocked(revealOwner)
  // Why only beside the chat: the Files panel is the hub's file tree, so "Show in Files" is its
  // answer to Reveal in Finder, which a server's file can never have.
  const inHub = useResearchPanelHost() !== null

  return (
    <>
      {inHub ? (
        <DropdownMenuItem onSelect={() => showFileInResearchFiles(file.worktreeId, file.filePath)}>
          <FolderTree />
          {translate('research.panels.editor.showInFiles', 'Show in Files')}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuItem
        disabled={revealBlocked}
        onSelect={() => void revealInFileManager(file.filePath, revealOwner)}
      >
        <ExternalLink />
        {getRevealInFileManagerLabel()}
        {revealBlocked ? <LocalOnlyMenuHint /> : null}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onCopyPath}>
        <Copy />
        {translate('auto.components.editor.EditorPanelHeader.7c08a1f990', 'Copy path')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void window.api.ui.writeClipboardText(file.relativePath)}>
        <Copy />
        {translate('auto.components.editor.EditorPanelHeader.269ce4842b', 'Copy relative path')}
      </DropdownMenuItem>
      {revealBlocked ? (
        <DropdownMenuItem onSelect={() => void downloadOpenFileToComputer(file)}>
          <Download />
          {translate('research.panels.editor.download', 'Download')}
        </DropdownMenuItem>
      ) : null}
    </>
  )
}
