import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { extractIpcErrorMessage } from '@/lib/ipc-error'
import type { ArxivPaperMetadata, LibraryScope } from '../../../../shared/research/research-library'
import { useResearchLibrary } from './research-library-store'
import {
  addLibraryPaper,
  findPaperByArxivId,
  paperFromArxiv
} from './research-library-paper-records'
import { canDownloadLibraryPdf, downloadLibraryArxivPdf } from './research-library-pdf-download'

const AUTHORS_SHOWN = 6

export function ResearchLibraryArxivDialog({
  scope,
  open,
  onOpenChange,
  onOpenPaper
}: {
  scope: LibraryScope
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenPaper: (paperId: string) => void
}): React.JSX.Element {
  const [reference, setReference] = useState('')
  const [metadata, setMetadata] = useState<ArxivPaperMetadata | null>(null)
  const [busy, setBusy] = useState<'lookup' | 'add' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const papers = useResearchLibrary((state) => state.document?.papers)
  const existing = metadata ? findPaperByArxivId(papers ?? [], scope, metadata.arxivId) : undefined
  const canDownload = canDownloadLibraryPdf(scope)

  function close(): void {
    onOpenChange(false)
    setReference('')
    setMetadata(null)
    setError(null)
  }

  async function lookup(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (busy || !reference.trim()) {
      return
    }
    setBusy('lookup')
    setError(null)
    setMetadata(null)
    try {
      setMetadata(await window.api.researchLibrary.lookupArxiv({ reference }))
    } catch (cause) {
      setError(
        extractIpcErrorMessage(
          cause,
          translate('research.library.arxiv.lookupFailed', 'arXiv lookup failed.')
        )
      )
    } finally {
      setBusy(null)
    }
  }

  async function add(): Promise<void> {
    if (!metadata || busy) {
      return
    }
    setBusy('add')
    setError(null)
    let pdfPath: string | undefined
    let pdfError: string | null = null
    if (canDownload) {
      try {
        pdfPath = (await downloadLibraryArxivPdf(scope, metadata.arxivId)).relativePath
      } catch (cause) {
        pdfError = extractIpcErrorMessage(
          cause,
          translate('research.library.arxiv.downloadFailed', 'The PDF download failed.')
        )
      }
    }
    try {
      const paper = paperFromArxiv(scope, metadata, pdfPath)
      await addLibraryPaper(paper)
      if (pdfError) {
        toast.error(
          translate('research.library.arxiv.addedWithoutPdf', 'Paper added without its PDF'),
          { description: pdfError }
        )
      }
      onOpenPaper(paper.id)
      close()
    } catch (cause) {
      setError(
        translate('research.library.arxiv.addFailed', 'Paper was not added. {{error}}', {
          error: String(cause)
        })
      )
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{translate('research.library.actions.arxiv', 'Add from arXiv')}</DialogTitle>
          <DialogDescription>
            {translate(
              'research.library.arxiv.description',
              'Paste an arXiv ID or an arXiv, alphaXiv, or Hugging Face Papers link.'
            )}
            {canDownload
              ? ` ${translate('research.library.arxiv.pdfSaved', "The PDF is saved in this project's Library folder.")}`
              : ''}
          </DialogDescription>
        </DialogHeader>
        <form className="flex gap-2" onSubmit={(event) => void lookup(event)}>
          <Input
            autoFocus
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder={translate(
              'research.library.arxiv.placeholder',
              '2410.12345 or https://arxiv.org/abs/…'
            )}
            aria-label={translate('research.library.arxiv.referenceLabel', 'arXiv ID or link')}
          />
          <Button type="submit" variant="outline" disabled={busy !== null || !reference.trim()}>
            {busy === 'lookup'
              ? translate('research.library.arxiv.lookingUp', 'Looking up…')
              : translate('research.library.arxiv.lookUp', 'Look up')}
          </Button>
        </form>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
        {metadata ? (
          <article className="max-h-[50vh] overflow-auto rounded-lg border border-border p-4 scrollbar-sleek">
            <p className="text-xs font-medium text-muted-foreground">
              arXiv:{metadata.arxivId}
              {metadata.primaryCategory ? ` · ${metadata.primaryCategory}` : ''}
              {metadata.year ? ` · ${metadata.year}` : ''}
            </p>
            <h3 className="mt-1 text-sm font-medium leading-snug">{metadata.title}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {metadata.authors.slice(0, AUTHORS_SHOWN).join(', ')}
              {metadata.authors.length > AUTHORS_SHOWN
                ? ` ${translate('research.library.arxiv.moreAuthors', 'and {{remaining}} more', {
                    remaining: metadata.authors.length - AUTHORS_SHOWN
                  })}`
                : ''}
            </p>
            {metadata.abstract ? (
              <p className="mt-3 line-clamp-6 text-xs leading-relaxed">{metadata.abstract}</p>
            ) : null}
          </article>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {translate('research.library.arxiv.cancel', 'Cancel')}
          </Button>
          {existing ? (
            <Button
              onClick={() => {
                onOpenPaper(existing.id)
                close()
              }}
            >
              {translate('research.library.arxiv.openSaved', 'Open saved paper')}
            </Button>
          ) : (
            <Button disabled={!metadata || busy !== null} onClick={() => void add()}>
              {busy === 'add'
                ? canDownload
                  ? translate('research.library.arxiv.downloading', 'Downloading PDF…')
                  : translate('research.library.arxiv.adding', 'Adding…')
                : translate('research.library.arxiv.addToLibrary', 'Add to library')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
