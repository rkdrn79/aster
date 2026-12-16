import { Copy, Download, ExternalLink, FolderOpen, LocateFixed, RefreshCw } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import { useShortcutLabel } from '@/hooks/useShortcutLabel'
import { getRevealInFileManagerLabel } from '@/lib/reveal-in-file-manager'
import type { PdfPagePoint } from '@/components/editor/pdf-page-point'
import { copyTextWithToast } from './research-save-to-computer'
import type { ProjectFileOwner } from './research-project-files'
import {
  copyProjectFilePath,
  openProjectFileExternally,
  projectFilesAreOnThisMac,
  revealProjectFile
} from './research-writing-file-actions'

/** Right-click on the PDF: jump to the TeX line, copy text, and get the file out to the Mac. */
export function ResearchWritingPdfContextMenu({
  children,
  owner,
  pdfPath,
  contextPoint,
  selectedText,
  canJump,
  busy,
  compiling,
  onJump,
  onDownload,
  onCompile
}: {
  children: React.ReactNode
  owner: ProjectFileOwner
  pdfPath: string
  /** The page spot of the last right-click, or null off a page. */
  contextPoint: PdfPagePoint | null
  selectedText: string | null
  /** SyncTeX can answer for this project. */
  canJump: boolean
  busy: boolean
  compiling: boolean
  onJump: (point: PdfPagePoint) => void
  onDownload: () => void
  onCompile: () => void
}): React.JSX.Element {
  const compileKey = useShortcutLabel('research.writing.compile')
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="h-full">{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-56">
        {canJump ? (
          <>
            <ContextMenuItem
              disabled={!contextPoint}
              onSelect={() => contextPoint && onJump(contextPoint)}
            >
              <LocateFixed aria-hidden />
              {translate('research.writing.pdf.showInTex', 'Show in TeX source')}
              <ContextMenuShortcut>
                {translate('research.writing.pdf.doubleClick', 'Double-click')}
              </ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        ) : null}
        <ContextMenuItem
          disabled={!selectedText}
          onSelect={() => selectedText && void copyTextWithToast(selectedText)}
        >
          <Copy aria-hidden />
          {translate('research.writing.pdf.copyText', 'Copy selected text')}
        </ContextMenuItem>
        <ContextMenuItem disabled={busy} onSelect={onDownload}>
          <Download aria-hidden />
          {translate('research.writing.pdf.download', 'Download PDF')}
        </ContextMenuItem>
        {projectFilesAreOnThisMac(owner) ? (
          <>
            <ContextMenuItem onSelect={() => void openProjectFileExternally(owner, pdfPath)}>
              <ExternalLink aria-hidden />
              {translate('research.writing.pdf.openExternal', 'Open in default app')}
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => void revealProjectFile(owner, pdfPath)}>
              <FolderOpen aria-hidden />
              {getRevealInFileManagerLabel()}
            </ContextMenuItem>
          </>
        ) : null}
        <ContextMenuItem onSelect={() => void copyProjectFilePath(owner, pdfPath, 'absolute')}>
          <Copy aria-hidden />
          {translate('research.writing.pdf.copyPath', 'Copy PDF path')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={compiling} onSelect={onCompile}>
          <RefreshCw aria-hidden />
          {translate('research.writing.pdf.compilePdf', 'Compile PDF')}
          <ContextMenuShortcut>{compileKey}</ContextMenuShortcut>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
