// Get a Library paper's PDF out: open it in the Mac's PDF app, show it in Finder, or save a copy.
// A paper on a server is read there and saved here first, since only this Mac can launch a file.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { extractIpcErrorMessage } from '@/lib/ipc-error'
import { revealInFileManager } from '@/lib/reveal-in-file-manager'
import { LOCAL_EXECUTION_HOST_ID, parseExecutionHostId } from '../../../../shared/execution-host'
import type { LibraryPaper } from '../../../../shared/research/research-library'
import { paperBibtexKey } from './research-library-citation'
import { downloadProjectFile, runDownloadWithToast } from './research-figure-download'
import { projectAbsolutePath } from './research-project-files'
import { safeDownloadName } from './research-save-to-computer'

type PaperPdfSubject = Pick<LibraryPaper, 'pdfPath' | 'scope' | 'title'> &
  Partial<Pick<LibraryPaper, 'bibtexKey' | 'authors' | 'year' | 'arxivId'>>

/** The name a saved copy gets: the key the paper is cited by, so the file says what it is. */
export function libraryPdfFileName(paper: PaperPdfSubject): string {
  return `${safeDownloadName(paperBibtexKey(paper), 'paper')}.pdf`
}

/** This Mac holds the file, so Finder and the default PDF app can reach it. */
export function libraryPdfIsOnThisMac(paper: Pick<LibraryPaper, 'scope'>): boolean {
  return paper.scope.hostId === LOCAL_EXECUTION_HOST_ID
}

/** Saves a copy to a folder the person picks, with the Reveal toast every download has. */
export function downloadLibraryPdf(paper: PaperPdfSubject): Promise<void> {
  const path = paper.pdfPath
  if (!path) {
    return Promise.resolve()
  }
  return runDownloadWithToast(() =>
    downloadProjectFile(paper.scope, path, libraryPdfFileName(paper))
  )
}

/** Opens the PDF in the default app; a server's paper is saved to this Mac first. */
export async function openLibraryPdfExternally(paper: PaperPdfSubject): Promise<void> {
  const path = paper.pdfPath
  if (!path) {
    return
  }
  try {
    let local: string
    if (libraryPdfIsOnThisMac(paper)) {
      local = projectAbsolutePath(paper.scope, path)
    } else {
      const saved = await downloadProjectFile(paper.scope, path, libraryPdfFileName(paper))
      if (saved.canceled) {
        return
      }
      local = saved.destinationPath
    }
    if (!(await window.api.shell.openFilePath(local, LOCAL_EXECUTION_HOST_ID))) {
      toast.error(
        translate('research.library.pdf.openFailed', "Couldn't open the PDF in its default app")
      )
    }
  } catch (cause) {
    toast.error(
      translate('research.library.pdf.openFailed', "Couldn't open the PDF in its default app"),
      {
        description: extractIpcErrorMessage(cause, '')
      }
    )
  }
}

/** Shows the PDF in Finder (this Mac's projects only). */
export function revealLibraryPdf(paper: PaperPdfSubject): Promise<void> {
  const path = paper.pdfPath
  if (!path || !libraryPdfIsOnThisMac(paper)) {
    return Promise.resolve()
  }
  return revealInFileManager(
    projectAbsolutePath(paper.scope, path),
    parseExecutionHostId(paper.scope.hostId)?.id ?? 'unresolved'
  )
}
