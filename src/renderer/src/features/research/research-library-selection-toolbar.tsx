import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Languages, Lightbulb, MessageCircleQuestion, Send } from 'lucide-react'
import type { PdfTextSelection } from '@/components/editor/pdf-text-selection'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { HIGHLIGHT_COLORS, type HighlightColor } from '../../../../shared/research/research-library'
import { HIGHLIGHT_STYLES } from './research-library-paper-records'
import { copyTextWithToast } from './research-save-to-computer'

export type ReaderSelectionAction =
  | { kind: 'explain' | 'translate'; selection: PdfTextSelection }
  | { kind: 'ask'; selection: PdfTextSelection; question: string }
  | { kind: 'highlight'; selection: PdfTextSelection; color: HighlightColor }

const TOOLBAR_WIDTH = 360

function highlightColorLabel(color: HighlightColor): string {
  switch (color) {
    case 'yellow':
      return translate('research.library.selection.highlightYellow', 'Highlight yellow')
    case 'green':
      return translate('research.library.selection.highlightGreen', 'Highlight green')
    case 'blue':
      return translate('research.library.selection.highlightBlue', 'Highlight blue')
    case 'pink':
      return translate('research.library.selection.highlightPink', 'Highlight pink')
  }
}

export function ResearchLibrarySelectionToolbar({
  selection,
  onAction,
  onClose
}: {
  selection: PdfTextSelection
  /** Resolves to an error message, or null when the action went through. */
  onAction: (action: ReaderSelectionAction) => Promise<string | null>
  onClose: () => void
}): React.JSX.Element {
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [asking, setAsking] = useState(false)
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Why: the toolbar is fixed to where the text was; once the page scrolls it points at nothing.
    const close = (event: Event): void => {
      if (!(event.target instanceof Node && toolbarRef.current?.contains(event.target))) {
        onClose()
      }
    }
    window.addEventListener('scroll', close, true)
    return () => window.removeEventListener('scroll', close, true)
  }, [onClose])

  async function run(action: ReaderSelectionAction): Promise<void> {
    if (busy) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const failure = await onAction(action)
      if (failure) {
        setError(failure)
        return
      }
      window.getSelection()?.removeAllRanges()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const left = Math.max(
    12,
    Math.min(selection.anchor.x - TOOLBAR_WIDTH / 2, window.innerWidth - TOOLBAR_WIDTH - 12)
  )
  const top = Math.max(
    12,
    Math.min(selection.anchor.y + 8, window.innerHeight - (asking ? 120 : 64))
  )

  return createPortal(
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label={translate('research.library.selection.label', 'Selected paper text')}
      className="research-pop-in surface-floating fixed z-[90] flex flex-col gap-2 rounded-xl p-1"
      style={{ left, top, width: TOOLBAR_WIDTH }}
      // Why: keeps the page selection painted while the user picks an action.
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) {
          event.preventDefault()
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="flex items-center gap-0.5">
        <Button
          size="xs"
          variant="ghost"
          className="h-7"
          disabled={busy}
          onClick={() => void run({ kind: 'explain', selection })}
        >
          <Lightbulb aria-hidden /> {translate('research.library.selection.explain', 'Explain')}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="h-7"
          disabled={busy}
          onClick={() => void run({ kind: 'translate', selection })}
        >
          <Languages aria-hidden /> {translate('research.library.selection.translate', 'Translate')}
        </Button>
        <Button
          size="xs"
          variant={asking ? 'secondary' : 'ghost'}
          className="h-7"
          aria-pressed={asking}
          disabled={busy}
          onClick={() => setAsking((value) => !value)}
        >
          <MessageCircleQuestion aria-hidden /> {translate('research.library.selection.ask', 'Ask')}
        </Button>
        <span className="mx-1 h-4 w-px shrink-0 rounded-full bg-border" aria-hidden />
        {HIGHLIGHT_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            disabled={busy}
            aria-label={highlightColorLabel(color)}
            title={highlightColorLabel(color)}
            className="flex size-6 items-center justify-center rounded-md transition-colors duration-(--duration-fast) hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            onClick={() => void run({ kind: 'highlight', selection, color })}
          >
            <span
              className="size-3.5 rounded-full border border-black/10"
              style={{ background: HIGHLIGHT_STYLES[color].swatch }}
            />
          </button>
        ))}
        <Button
          size="icon-xs"
          variant="ghost"
          className="ml-auto size-7"
          aria-label={translate('research.library.selection.copy', 'Copy selected text')}
          onClick={() => {
            void copyTextWithToast(selection.text)
            onClose()
          }}
        >
          <Copy aria-hidden />
        </Button>
      </div>
      {asking ? (
        <form
          className="research-pane-in flex gap-2 px-1 pb-1"
          onSubmit={(event) => {
            event.preventDefault()
            if (question.trim()) {
              void run({ kind: 'ask', selection, question })
            }
          }}
        >
          <Input
            autoFocus
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={translate(
              'research.library.selection.askPlaceholder',
              'Ask about this passage…'
            )}
            className="h-7 text-xs"
            aria-label={translate(
              'research.library.selection.question',
              'Question about the selected text'
            )}
          />
          <Button
            type="submit"
            size="icon-xs"
            className="size-7"
            disabled={busy || !question.trim()}
            aria-label={translate('research.library.selection.send', 'Send question')}
          >
            <Send aria-hidden />
          </Button>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="px-2 pb-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>,
    document.body
  )
}
