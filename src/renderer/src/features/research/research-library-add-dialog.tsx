import { useEffect, useState } from 'react'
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
import type { LibraryScope } from '../../../../shared/research/research-library'
import { findLibraryPaperMatch } from '../../../../shared/research/research-library-paper-match'
import { useResearchLibrary } from './research-library-store'
import { addLibraryDrafts, resolvePaperMention } from './research-library-add'
import { paperMentionFromInput } from './research-library-input'
import type { LibraryPaperDraft } from './research-library-paper-records'
import { canDownloadLibraryPdf } from './research-library-pdf-download'

const AUTHORS_SHOWN = 6

/** What the person typed or pasted, and why the add dialog cannot use it, in plain words. */
function lookupFailureText(cause: unknown): string {
  return extractIpcErrorMessage(
    cause,
    translate(
      'research.library.addDialog.lookupFailed',
      "Couldn't look that up. Check the connection and try again."
    )
  )
}

/**
 * Add a paper by the one thing a researcher has at hand: a DOI, an arXiv ID, or a link to the
 * paper (arXiv, alphaXiv, Hugging Face Papers, OpenReview, ACL Anthology, Semantic Scholar). It
 * looks the paper up first, so the person sees what will be added.
 */
export function ResearchLibraryAddDialog({
  scope,
  open,
  initialReference,
  onOpenChange,
  onOpenPaper
}: {
  scope: LibraryScope
  open: boolean
  /** A reference pasted into the Library: looked up as soon as the dialog opens. */
  initialReference?: string
  onOpenChange: (open: boolean) => void
  onOpenPaper: (paperId: string) => void
}): React.JSX.Element {
  const [reference, setReference] = useState('')
  const [draft, setDraft] = useState<LibraryPaperDraft | null>(null)
  const [busy, setBusy] = useState<'lookup' | 'add' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const papers = useResearchLibrary((state) => state.document?.papers)
  const existing = draft ? findLibraryPaperMatch(papers ?? [], scope, draft) : undefined
  const canDownload = canDownloadLibraryPdf(scope)

  function close(): void {
    onOpenChange(false)
    setReference('')
    setDraft(null)
    setError(null)
  }

  async function lookUp(text: string): Promise<void> {
    if (!text.trim()) {
      return
    }
    setBusy('lookup')
    setError(null)
    setDraft(null)
    try {
      const mention = paperMentionFromInput(text)
      if (!mention) {
        setError(
          translate(
            'research.library.addDialog.unrecognized',
            'That is not a DOI, arXiv ID or paper link. For a PDF file, drop it on the Library or use Import PDF.'
          )
        )
        return
      }
      const resolution = await resolvePaperMention(mention)
      if (resolution.kind === 'none') {
        setError(
          translate('research.library.addPaper.notFound', 'No paper was found for that reference.')
        )
        return
      }
      setDraft(resolution.draft)
    } catch (cause) {
      setError(lookupFailureText(cause))
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => {
    if (open && initialReference) {
      setReference(initialReference)
      void lookUp(initialReference)
    }
    // Why only on open: later edits to the field are the person's, looked up on Enter.
  }, [open, initialReference])

  async function add(): Promise<void> {
    if (!draft || busy) {
      return
    }
    setBusy('add')
    setError(null)
    try {
      const { papers: added, pdfFailure } = await addLibraryDrafts(scope, [{ draft }])
      const paper = added[0] ?? existing
      if (pdfFailure) {
        toast.error(
          translate('research.library.arxiv.addedWithoutPdf', 'Paper added without its PDF'),
          { description: pdfFailure }
        )
      }
      if (paper) {
        onOpenPaper(paper.id)
      }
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

  const authors = draft?.authors?.split(',').map((name) => name.trim()) ?? []
  const eyebrow = draft
    ? [
        draft.arxivId ? `arXiv:${draft.arxivId}` : null,
        draft.doi ? `DOI ${draft.doi}` : null,
        draft.year ? String(draft.year) : null
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{translate('research.library.addDialog.title', 'Add a paper')}</DialogTitle>
          <DialogDescription>
            {translate(
              'research.library.addDialog.description',
              'Paste a DOI, an arXiv ID, or a link to the paper (arXiv, alphaXiv, Hugging Face Papers, OpenReview, ACL Anthology).'
            )}
            {canDownload
              ? ` ${translate('research.library.arxiv.pdfSaved', "The PDF is saved in this project's Library folder.")}`
              : ''}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy) {
              void lookUp(reference)
            }
          }}
        >
          <Input
            autoFocus
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder={translate(
              'research.library.addDialog.placeholder',
              '10.1145/… or 2410.12345 or https://…'
            )}
            aria-label={translate(
              'research.library.addDialog.referenceLabel',
              'DOI, arXiv ID or link'
            )}
          />
          <Button type="submit" variant="outline" disabled={busy !== null || !reference.trim()}>
            {busy === 'lookup'
              ? translate('research.library.arxiv.lookingUp', 'Looking up…')
              : translate('research.library.arxiv.lookUp', 'Look up')}
          </Button>
        </form>
        {error ? (
          <div role="alert" className="flex items-start justify-between gap-3">
            <p className="min-w-0 text-xs text-destructive">{error}</p>
            {reference.trim() && !busy ? (
              <Button
                size="xs"
                variant="ghost"
                className="shrink-0"
                onClick={() => void lookUp(reference)}
              >
                {translate('research.library.addDialog.retry', 'Try again')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {draft ? (
          <article className="max-h-[50vh] overflow-auto rounded-lg border border-border p-4 scrollbar-sleek">
            {eyebrow ? (
              <p className="text-xs font-medium text-muted-foreground tabular-nums">{eyebrow}</p>
            ) : null}
            <h3 className="mt-1 text-sm font-medium leading-snug">{draft.title}</h3>
            {authors.length ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {authors.slice(0, AUTHORS_SHOWN).join(', ')}
                {authors.length > AUTHORS_SHOWN
                  ? ` ${translate('research.library.arxiv.moreAuthors', 'and {{remaining}} more', {
                      remaining: authors.length - AUTHORS_SHOWN
                    })}`
                  : ''}
              </p>
            ) : null}
            {draft.venue ? (
              <p className="mt-1 text-xs text-muted-foreground">{draft.venue}</p>
            ) : null}
            {draft.abstract ? (
              <p className="mt-3 line-clamp-6 text-xs leading-relaxed">{draft.abstract}</p>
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
            <Button disabled={!draft || busy !== null} onClick={() => void add()}>
              {busy === 'add'
                ? canDownload && draft?.arxivId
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
