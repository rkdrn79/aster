import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Copy, Highlighter, Lightbulb, LocateFixed, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { translate } from '@/i18n/i18n'
import type { PaperHighlight } from '../../../../shared/research/research-library'
import {
  HIGHLIGHT_STYLES,
  removePaperHighlight,
  restorePaperHighlight,
  updatePaperHighlight
} from './research-library-paper-records'
import { copyTextWithToast } from './research-save-to-computer'

function HighlightNote({ highlight }: { highlight: PaperHighlight }): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(highlight.note ?? '')

  async function save(): Promise<void> {
    try {
      await updatePaperHighlight(highlight.id, { note: draft })
      setEditing(false)
    } catch (cause) {
      toast.error(translate('research.library.highlights.noteFailed', 'Note was not saved'), {
        description: String(cause)
      })
    }
  }

  if (editing) {
    return (
      <div className="mt-2 space-y-2">
        <Textarea
          autoFocus
          rows={3}
          value={draft}
          maxLength={10_000}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={translate(
            'research.library.highlights.notePlaceholder',
            'Why this matters…'
          )}
          className="text-xs"
        />
        <div className="flex gap-1">
          <Button size="xs" onClick={() => void save()}>
            {translate('research.library.highlights.saveNote', 'Save note')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              setDraft(highlight.note ?? '')
              setEditing(false)
            }}
          >
            {translate('research.library.arxiv.cancel', 'Cancel')}
          </Button>
        </div>
      </div>
    )
  }
  return highlight.note ? (
    <button
      type="button"
      className="mt-2 block w-full whitespace-pre-wrap rounded-md text-left text-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
      onClick={() => setEditing(true)}
    >
      {highlight.note}
    </button>
  ) : (
    <Button size="xs" variant="link" className="mt-1 h-auto px-0" onClick={() => setEditing(true)}>
      {translate('research.library.highlights.addNote', 'Add note')}
    </Button>
  )
}

export function ResearchLibraryHighlights({
  highlights,
  onNavigate,
  onExplain
}: {
  highlights: readonly PaperHighlight[]
  onNavigate: (highlight: PaperHighlight) => void
  onExplain: (highlight: PaperHighlight) => Promise<string | null>
}): React.JSX.Element {
  const ordered = useMemo(
    () =>
      [...highlights].sort(
        (a, b) => a.pageNumber - b.pageNumber || (a.rects[0]?.y ?? 0) - (b.rects[0]?.y ?? 0)
      ),
    [highlights]
  )

  if (!ordered.length) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <Highlighter className="size-6 text-muted-foreground" aria-hidden />
        <p className="max-w-xs text-sm text-muted-foreground">
          {translate(
            'research.library.highlights.empty',
            'Select text in the PDF and pick a color to keep a highlight here'
          )}
        </p>
      </div>
    )
  }

  return (
    <ul className="scrollbar-sleek min-h-0 flex-1 space-y-2 overflow-auto p-3">
      {ordered.map((highlight) => (
        <li key={highlight.id} className="rounded-lg border border-border p-3">
          <div className="flex items-center gap-1">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: HIGHLIGHT_STYLES[highlight.color].swatch }}
              aria-hidden
            />
            <span className="ml-1 text-2xs text-muted-foreground">
              {translate('research.library.highlights.page', 'Page {{page}}', {
                page: highlight.pageNumber
              })}
            </span>
            <span className="ml-auto flex">
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={translate('research.library.highlights.goTo', 'Go to highlight')}
                title={translate('research.library.highlights.goTo', 'Go to highlight')}
                onClick={() => onNavigate(highlight)}
              >
                <LocateFixed aria-hidden />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={translate(
                  'research.library.highlights.explain',
                  'Explain highlight with the reading agent'
                )}
                onClick={() =>
                  void onExplain(highlight).then((error) => {
                    if (error) {
                      toast.error(error)
                    }
                  })
                }
              >
                <Lightbulb aria-hidden />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={translate('research.library.highlights.copy', 'Copy highlight')}
                title={translate('research.library.highlights.copy', 'Copy highlight')}
                onClick={() => void copyTextWithToast(highlight.text)}
              >
                <Copy aria-hidden />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={translate('research.library.highlights.delete', 'Delete highlight')}
                title={translate('research.library.highlights.delete', 'Delete highlight')}
                onClick={() =>
                  void removePaperHighlight(highlight.id).then(
                    () =>
                      toast(translate('research.library.highlights.deleted', 'Highlight deleted'), {
                        action: {
                          label: translate('research.library.remove.undo', 'Undo'),
                          onClick: () =>
                            void restorePaperHighlight(highlight).catch((cause: unknown) =>
                              toast.error(
                                translate(
                                  'research.library.remove.undoFailed',
                                  "Couldn't bring it back"
                                ),
                                { description: String(cause) }
                              )
                            )
                        }
                      }),
                    (cause: unknown) =>
                      toast.error(
                        translate(
                          'research.library.highlights.deleteFailed',
                          'Highlight was not deleted'
                        ),
                        { description: String(cause) }
                      )
                  )
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </span>
          </div>
          <blockquote
            className="mt-2 line-clamp-5 border-l-2 pl-2 text-xs leading-relaxed"
            style={{ borderColor: HIGHLIGHT_STYLES[highlight.color].swatch }}
          >
            {highlight.text}
          </blockquote>
          <HighlightNote highlight={highlight} />
        </li>
      ))}
    </ul>
  )
}
