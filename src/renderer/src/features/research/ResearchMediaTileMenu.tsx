import { Copy, Download } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import { copyImageFromSrcWithToast, saveImageFromSrcWithToast } from '@/lib/image-save-copy'
import { isWebClientLocation } from '@/lib/web-client-location'
import { downloadProjectFile, runDownloadWithToast } from './research-figure-download'
import type { ResearchMediaEntry } from './research-media-players'

/** What a right-click on a media file offers: save it, copy a picture, enlarge it. */
export function ResearchMediaTileMenu({
  entry,
  url,
  onOpen,
  children
}: {
  entry: ResearchMediaEntry
  /** The URL the tile shows, once it has one. */
  url: string | null
  onOpen?: () => void
  children: React.ReactElement
}): React.JSX.Element {
  if (isWebClientLocation()) {
    return children
  }
  const path = entry.paths[0]
  const fileName = path?.split(/[\\/]/).at(-1) ?? 'file'
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        {onOpen ? (
          <ContextMenuItem disabled={!url} onSelect={onOpen}>
            {translate('research.media.enlarge', 'Enlarge')}
          </ContextMenuItem>
        ) : null}
        {entry.kind === 'image' ? (
          <>
            <ContextMenuItem
              disabled={!url}
              onSelect={() => url && void saveImageFromSrcWithToast(url, fileName)}
            >
              <Download aria-hidden />
              {translate('components.editor.imageViewer.saveImageAs', 'Save image as…')}
            </ContextMenuItem>
            <ContextMenuItem
              disabled={!url}
              onSelect={() => url && void copyImageFromSrcWithToast(url)}
            >
              <Copy aria-hidden />
              {translate('components.editor.imageViewer.copyImage', 'Copy image')}
            </ContextMenuItem>
          </>
        ) : (
          <ContextMenuItem
            disabled={!path}
            onSelect={() =>
              path &&
              void runDownloadWithToast(() =>
                downloadProjectFile(
                  {
                    hostId: entry.source.hostId,
                    workspaceId: entry.source.workspaceId,
                    workspacePath: entry.source.workspacePath
                  },
                  path,
                  fileName
                )
              )
            }
          >
            <Download aria-hidden />
            {translate('research.media.saveFile', 'Save file…')}
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
