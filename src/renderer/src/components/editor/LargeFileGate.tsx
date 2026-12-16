import { Download, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store'
import type { OpenFile } from '@/store/slices/editor'
import { translate } from '@/i18n/i18n'
import { getConnectionIdFromState } from '@/lib/connection-context'
import { isRevealOrEditorOpenBlocked } from '@/lib/local-path-open-guard'
import {
  getRevealInFileManagerLabel,
  getWorkspaceFileRevealOwner,
  revealInFileManager
} from '@/lib/reveal-in-file-manager'
import { formatBytes } from '../status-bar/workspace-space-format'
import {
  LARGE_FILE_ASK_BYTES,
  LARGE_FILE_REFUSE_BYTES,
  type LargeFileInfo
} from '../../../../shared/large-file-guard'
import { downloadOpenFileToComputer } from './editor-file-download'

/** Where a text file past the size guard waits: Load anyway below the hard limit, Download or Reveal always. */
export function LargeFileGate({
  file,
  info,
  onLoad
}: {
  file: OpenFile
  info: LargeFileInfo
  onLoad: () => void
}): React.JSX.Element {
  const revealOwner = useAppStore((state) =>
    getWorkspaceFileRevealOwner(state, file.worktreeId, {
      connectionId: file.externalSshTargetId ?? getConnectionIdFromState(state, file.worktreeId),
      runtimeEnvironmentId: file.runtimeEnvironmentId
    })
  )
  // Why: a server's file cannot be shown in Finder, so it is downloaded; a local one is revealed.
  const remote = isRevealOrEditorOpenBlocked(revealOwner)
  const refused = info.state === 'refused'
  return (
    <div
      data-testid="large-file-gate"
      className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center"
    >
      <div className="space-y-1">
        <div className="text-sm font-medium text-foreground">
          {refused
            ? translate('editor.largeFile.tooLarge', 'Too large to open here')
            : translate('editor.largeFile.title', 'Large file')}
          <span className="ml-2 tabular-nums text-muted-foreground">{formatBytes(info.size)}</span>
        </div>
        <div className="max-w-sm text-xs text-muted-foreground">
          {refused
            ? translate(
                'editor.largeFile.refusedHint',
                'The editor opens files up to {{limit}}. Open it in another app.',
                { limit: formatBytes(LARGE_FILE_REFUSE_BYTES) }
              )
            : translate(
                'editor.largeFile.askHint',
                'Files over {{limit}} can make the editor slow, so this one opens read-only.',
                { limit: formatBytes(LARGE_FILE_ASK_BYTES) }
              )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {refused ? null : (
          <Button type="button" variant="secondary" size="xs" onClick={onLoad}>
            {translate('editor.largeFile.load', 'Load anyway')}
          </Button>
        )}
        {remote ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void downloadOpenFileToComputer(file)}
          >
            <Download />
            {translate('research.panels.editor.download', 'Download')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void revealInFileManager(file.filePath, revealOwner)}
          >
            <ExternalLink />
            {getRevealInFileManagerLabel()}
          </Button>
        )}
      </div>
    </div>
  )
}
