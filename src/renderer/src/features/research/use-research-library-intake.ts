// How papers reach the Library without the Add button: a DOI or link pasted into it, a PDF dropped
// on it or pasted into it, and BibTeX going out for the papers the list shows.
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { extractIpcErrorMessage } from '@/lib/ipc-error'
import type { LibraryPaper, LibraryScope } from '../../../../shared/research/research-library'
import { papersBibtexFile } from './research-library-citation'
import { paperMentionFromPaste } from './research-library-input'
import { importBibliographyWithToasts } from './research-library-bibliography-toasts'
import {
  importPdfFilePaper,
  importPdfPaper,
  isPdfFile,
  updateLibraryPaper
} from './research-library-paper-records'
import { copyTextWithToast, saveTextWithToast } from './research-save-to-computer'

function hasFiles(transfer: DataTransfer | null): boolean {
  return Boolean(transfer && [...transfer.types].includes('Files'))
}

export function useResearchLibraryIntake({
  scope,
  canImportFiles,
  shownPapers,
  openPaper,
  onError
}: {
  scope: LibraryScope
  canImportFiles: boolean
  /** Papers the list shows now; the BibTeX export covers these. */
  shownPapers: readonly LibraryPaper[]
  openPaper: (paperId: string) => void
  onError: (message: string | null) => void
}) {
  const root = useRef<HTMLElement>(null)
  const [addOpen, setAddOpen] = useState(false)
  // A reference pasted into the Library: the add dialog opens on it and looks it up at once.
  const [pastedReference, setPastedReference] = useState<string | undefined>()
  const [dropping, setDropping] = useState(false)
  const [importingBibliography, setImportingBibliography] = useState(false)
  const [bibliographyProgress, setBibliographyProgress] = useState<string | null>(null)

  async function importPdf(): Promise<void> {
    onError(null)
    try {
      const paper = await importPdfPaper(scope)
      if (paper) {
        openPaper(paper.id)
      }
    } catch (cause) {
      onError(
        extractIpcErrorMessage(
          cause,
          translate('research.library.page.importPdfFailed', 'The PDF was not imported.')
        )
      )
    }
  }

  async function importBibliography(): Promise<void> {
    onError(null)
    setImportingBibliography(true)
    try {
      await importBibliographyWithToasts(scope, setBibliographyProgress)
    } catch (cause) {
      onError(
        extractIpcErrorMessage(
          cause,
          translate(
            'research.library.page.importBibliographyFailed',
            'The bibliography was not imported.'
          )
        )
      )
    } finally {
      setImportingBibliography(false)
      setBibliographyProgress(null)
    }
  }

  async function attachPdf(paper: LibraryPaper): Promise<void> {
    onError(null)
    try {
      const result = await window.api.researchLibrary.importPdf({
        workspacePath: scope.workspacePath
      })
      if (result.status === 'imported') {
        await updateLibraryPaper(paper.id, (current) => ({
          ...current,
          pdfPath: result.relativePath
        }))
      }
    } catch (cause) {
      onError(
        extractIpcErrorMessage(
          cause,
          translate('research.library.page.attachPdfFailed', 'The PDF was not attached.')
        )
      )
    }
  }

  /** PDFs dropped on the Library or pasted into it: each is copied into the project and added. */
  async function addPdfFiles(files: readonly File[]): Promise<void> {
    if (!canImportFiles) {
      toast.message(
        translate(
          'research.library.drop.localOnly',
          'PDF files can be added to projects on this computer. For a server project, add the paper by DOI, arXiv ID or link.'
        )
      )
      return
    }
    onError(null)
    let last: LibraryPaper | null = null
    let added = 0
    for (const file of files) {
      try {
        const paper = await importPdfFilePaper(scope, file)
        if (paper) {
          last = paper
          added += 1
        }
      } catch (cause) {
        onError(
          extractIpcErrorMessage(
            cause,
            translate('research.library.page.importPdfFailed', 'The PDF was not imported.')
          )
        )
      }
    }
    if (last) {
      openPaper(last.id)
    }
    if (added > 1) {
      toast.success(
        translate('research.library.drop.added', '{{count}} PDFs added to the Library', {
          count: added
        })
      )
    }
  }

  function openAddWith(reference: string | undefined): void {
    setPastedReference(reference)
    setAddOpen(true)
  }

  // Why a document listener: a paste lands on the page body when no field has focus, and the
  // Library should take a DOI or link pasted there. A paste into any field stays that field's.
  const handlePaste = useRef<(event: ClipboardEvent) => void>(() => undefined)
  handlePaste.current = (event) => {
    const section = root.current
    const active = window.document.activeElement
    const inField =
      active instanceof HTMLElement &&
      (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))
    if (
      !section ||
      section.offsetParent === null ||
      inField ||
      (active && active !== window.document.body && !section.contains(active))
    ) {
      return
    }
    const pdfs = [...(event.clipboardData?.files ?? [])].filter(isPdfFile)
    if (pdfs.length) {
      event.preventDefault()
      void addPdfFiles(pdfs)
      return
    }
    const text = event.clipboardData?.getData('text/plain') ?? ''
    if (paperMentionFromPaste(text)) {
      event.preventDefault()
      openAddWith(text.trim())
    }
  }
  useEffect(() => {
    const listener = (event: ClipboardEvent): void => handlePaste.current(event)
    window.document.addEventListener('paste', listener)
    return () => window.document.removeEventListener('paste', listener)
  }, [])

  const dropProps = {
    onDragOver: (event: React.DragEvent) => {
      if (hasFiles(event.dataTransfer)) {
        event.preventDefault()
        setDropping(true)
      }
    },
    onDragLeave: (event: React.DragEvent) => {
      if (
        !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))
      ) {
        setDropping(false)
      }
    },
    onDrop: (event: React.DragEvent) => {
      setDropping(false)
      const pdfs = [...event.dataTransfer.files].filter(isPdfFile)
      if (pdfs.length) {
        event.preventDefault()
        event.stopPropagation()
        void addPdfFiles(pdfs)
        return
      }
      // A link dragged in from a browser.
      const link =
        event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain')
      if (paperMentionFromPaste(link)) {
        event.preventDefault()
        event.stopPropagation()
        openAddWith(link.trim())
      }
    }
  }

  const copyShownBibtex = useCallback(
    () =>
      void copyTextWithToast(
        papersBibtexFile(shownPapers),
        translate('research.library.export.bibtexWhat', 'BibTeX for {{count}} papers', {
          count: shownPapers.length,
          defaultValue_one: 'BibTeX for {{count}} paper'
        })
      ),
    [shownPapers]
  )
  const saveShownBibtex = useCallback(
    () =>
      void saveTextWithToast(papersBibtexFile(shownPapers), 'library.bib', 'application/x-bibtex'),
    [shownPapers]
  )

  return {
    root,
    addOpen,
    setAddOpen,
    pastedReference,
    clearPastedReference: () => setPastedReference(undefined),
    dropping,
    dropProps,
    openAddWith,
    copyShownBibtex,
    saveShownBibtex,
    importPdf,
    importBibliography,
    attachPdf,
    importingBibliography,
    bibliographyProgress
  }
}
