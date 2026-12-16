import { useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { ResearchChip } from './research-chip'
import { translate } from '@/i18n/i18n'

export type CanvasViewport = { scrollX: number; scrollY: number; zoom: number }
export type SceneBox = { x: number; y: number; width: number; height: number }

/** A scene box in the canvas container's pixels. */
export function viewportBox(box: SceneBox, viewport: CanvasViewport): SceneBox {
  return {
    x: (box.x + viewport.scrollX) * viewport.zoom,
    y: (box.y + viewport.scrollY) * viewport.zoom,
    width: box.width * viewport.zoom,
    height: box.height * viewport.zoom
  }
}

/** Ready-made requests for a selection; a chip fills the prompt, it does not send it. */
// Why getters: the chip's name follows the language; the request it fills stays what the agent reads.
export const ASK_CHIPS: readonly { readonly label: string; prompt: string }[] = [
  {
    get label() {
      return translate('research.figures.askChips.align', 'Align')
    },
    prompt: 'Align these and space them evenly.'
  },
  {
    get label() {
      return translate('research.figures.askChips.sameSize', 'Same size')
    },
    prompt: 'Give these the same size.'
  },
  {
    get label() {
      return translate('research.figures.askChips.consistent', 'Make consistent')
    },
    prompt: 'Make these consistent in style, size and spacing.'
  },
  {
    get label() {
      return translate('research.figures.askChips.connect', 'Connect')
    },
    prompt: 'Connect these with arrows in reading order.'
  },
  {
    get label() {
      return translate('research.figures.askChips.explain', 'Explain')
    },
    prompt: 'Explain what these show; change nothing.'
  }
]

const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform)

type AskProps = {
  title: string
  placeholder: string
  /** Where to open, in container pixels (it opens under this box); null centers it at the top. */
  anchor: SceneBox | null
  /** Chips that fill the prompt (Ask about selection). */
  chips?: readonly { label: string; prompt: string }[]
  error: string | null
  sending: boolean
  onSend: (prompt: string) => void
  onCancel: () => void
}

/** The small prompt box Generate in area and Ask about selection open on the canvas. */
export function ResearchFigureAskBox({
  title,
  placeholder,
  anchor,
  chips,
  error,
  sending,
  onSend,
  onCancel
}: AskProps): React.JSX.Element {
  const [prompt, setPrompt] = useState('')
  const fieldRef = useRef<HTMLTextAreaElement | null>(null)
  const send = (): void => {
    if (prompt.trim() && !sending) {
      onSend(prompt.trim())
    }
  }
  const style = anchor
    ? { left: Math.max(8, anchor.x), top: Math.max(8, anchor.y + anchor.height + 8) }
    : { left: '50%', top: 12, transform: 'translateX(-50%)' }
  return (
    <div
      role="dialog"
      aria-label={title}
      className="research-pop-in surface-floating absolute z-20 w-80 max-w-[calc(100%-1rem)] rounded-2xl p-3"
      style={style}
    >
      <div className="mb-2 flex items-center gap-2 text-[13px] font-medium">
        <span className="min-w-0 flex-1 truncate" title={title}>
          {title}
        </span>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={translate('research.figures.rename.cancel', 'Cancel')}
          onClick={onCancel}
        >
          <X aria-hidden />
        </Button>
      </div>
      {chips?.length ? (
        <div
          className="mb-2 flex flex-wrap gap-1"
          role="group"
          aria-label={translate('research.figures.askChips.region', 'Suggested requests')}
        >
          {chips.map((chip) => (
            <ResearchChip
              key={chip.label}
              className="h-6 px-3"
              onClick={() => {
                setPrompt(chip.prompt)
                fieldRef.current?.focus()
              }}
            >
              {chip.label}
            </ResearchChip>
          ))}
        </div>
      ) : null}
      <Textarea
        ref={fieldRef}
        autoFocus
        value={prompt}
        rows={3}
        placeholder={placeholder}
        aria-label={title}
        className="min-h-16"
        onChange={(event) => setPrompt(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            send()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            onCancel()
          }
        }}
      />
      {error ? (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex items-center justify-end gap-2">
        <span className="mr-auto text-2xs text-muted-foreground">
          {translate('research.figures.ask.keys', '{{keys}} to send · Esc to close', {
            keys: isMac ? '⌘↵' : 'Ctrl+Enter'
          })}
        </span>
        <Button size="xs" variant="ghost" className="h-7" onClick={onCancel}>
          {translate('research.figures.rename.cancel', 'Cancel')}
        </Button>
        <Button size="xs" className="h-7" disabled={!prompt.trim() || sending} onClick={send}>
          {sending
            ? translate('research.figures.turnPhase.sending', 'Sending…')
            : translate('research.figures.ask.send', 'Send to agent')}
        </Button>
      </div>
    </div>
  )
}

/** "Generating…" over each area the agent is still filling. */
export function ResearchFigurePendingAreas({
  areas,
  viewport,
  onDismiss
}: {
  areas: readonly (SceneBox & { id: string })[]
  viewport: CanvasViewport
  onDismiss: (id: string) => void
}): React.JSX.Element {
  return (
    <>
      {areas.map((area) => {
        const box = viewportBox(area, viewport)
        return (
          <div
            key={area.id}
            // Why white: the area sits on the paper, which stays light in either app theme.
            className="pointer-events-none absolute z-10 flex items-center justify-center rounded-lg bg-white/60"
            style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
          >
            <span
              role="status"
              className="research-pop-in surface-floating pointer-events-auto flex h-7 items-center gap-2 rounded-lg pr-1 pl-3 text-xs"
            >
              <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
              <span className="text-shimmer">
                {translate('research.figures.areas.generating', 'Generating…')}
              </span>
              <button
                type="button"
                aria-label={translate(
                  'research.figures.areas.stopWaiting',
                  'Stop waiting for this area'
                )}
                className="flex size-5 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={() => onDismiss(area.id)}
              >
                <X className="size-4" aria-hidden />
              </button>
            </span>
          </div>
        )
      })}
    </>
  )
}
