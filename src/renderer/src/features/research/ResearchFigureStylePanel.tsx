import { useState } from 'react'
import { Check, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import {
  FIGURE_STYLES,
  figureStyle,
  type FigureStyle,
  type FigureStyleName
} from '../../../../research-harness/research-figures-style.mjs'
import { ACCENT_NAMES, checkAccent, parseAccentHex } from './research-figure-accent'
import { useFigureEditorHandle } from './research-figure-editor-handle'
import { FIGURE_MOD_KEY } from './research-figure-shortcuts'
import { applyPaperStyle, type PaperStyleChoice } from './research-figure-style-apply'
import { presetName, ResearchFigureStyleTile } from './ResearchFigureStyleTile'
import { figureVisions, setFigureVision, useFigureVision } from './ResearchFigureVisionPreview'
import { useFigurePaperStyle, type FigurePaperStyle } from './use-figure-paper-style'
import { translate } from '@/i18n/i18n'

const isPreset = (name: string): name is FigureStyleName => Object.hasOwn(FIGURE_STYLES, name)
const PRESETS = Object.keys(FIGURE_STYLES).filter(isPreset)
const UNDO = FIGURE_MOD_KEY === 'Cmd' ? '⌘Z' : 'Ctrl+Z'

function Heading({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-3 pt-4 pb-2">
      <h3 className="flex-1 text-2xs leading-4 font-medium text-muted-foreground">{children}</h3>
      {aside}
    </div>
  )
}

function chooserText(paper: FigurePaperStyle): string {
  return paper.styleBy === 'person'
    ? translate('research.figures.style.byPerson', 'Your choice; the Figure agent keeps it')
    : paper.styleBy === 'agent'
      ? translate('research.figures.style.byAgent', 'Picked by the Figure agent')
      : translate('research.figures.style.byDefault', 'Default; the agent picks by genre')
}

function Swatch({ fill, stroke }: { fill: string; stroke: string }) {
  return (
    <span
      aria-hidden
      className="size-4 shrink-0 rounded-full border-2"
      style={{ backgroundColor: fill, borderColor: stroke }}
    />
  )
}

function Notes({ notes }: { notes: readonly string[] }) {
  return notes.length ? (
    <ul className="space-y-0.5 px-3 pt-2 text-2xs text-muted-foreground" role="status">
      {notes.map((note) => (
        <li key={note} className="flex items-start gap-1">
          <TriangleAlert className="mt-px size-4 shrink-0 text-status-warning" aria-hidden />
          {note}
        </li>
      ))}
    </ul>
  ) : null
}

function Presets({
  current,
  disabled,
  onPick
}: {
  current: FigureStyle
  disabled: boolean
  onPick: (choice: PaperStyleChoice) => void
}) {
  return (
    <div
      className="grid grid-cols-3 gap-2 px-3"
      role="group"
      aria-label={translate('research.figures.style.paperStyle', 'Paper style')}
    >
      {PRESETS.map((name) => {
        const chosen = current.name === name
        // Why the current accent on the chosen tile only: every other preset comes with its own.
        const style = chosen ? current : figureStyle(name)
        const label = presetName(FIGURE_STYLES[name].label)
        return (
          <button
            key={name}
            type="button"
            aria-pressed={chosen}
            aria-label={label}
            title={FIGURE_STYLES[name].label}
            disabled={disabled}
            className="group flex min-w-0 flex-col gap-1 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
            onClick={() => onPick({ style: name })}
          >
            <span
              className={cn(
                'block h-14 overflow-hidden rounded-lg border border-border transition-[border-color,box-shadow] duration-(--duration-fast) group-hover:border-foreground/30 group-hover:shadow-raised',
                chosen && 'border-foreground ring-1 ring-foreground group-hover:border-foreground'
              )}
            >
              <ResearchFigureStyleTile style={style} />
            </span>
            <span className="flex items-center gap-1 truncate text-2xs text-foreground">
              {chosen ? <Check className="size-4 shrink-0" aria-hidden /> : null}
              {label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function Accents({
  current,
  paper,
  disabled,
  onPick
}: {
  current: FigureStyle
  paper: FigurePaperStyle
  disabled: boolean
  onPick: (choice: PaperStyleChoice) => void
}) {
  const [draft, setDraft] = useState('')
  const hex = parseAccentHex(draft)
  const mono = current.name === 'print-mono'
  const shown = hex ?? current.accentName
  const check = shown && !mono ? checkAccent(shown, paper.redLoss) : null
  const custom = current.accentName?.startsWith('#') ? current.accentName : null
  return (
    <div>
      <Heading
        aside={
          current.name === 'categorical' ? (
            <span className="text-2xs text-muted-foreground">
              {translate('research.figures.style.firstKind', 'recolors the first kind')}
            </span>
          ) : null
        }
      >
        {translate('research.figures.style.accent', 'Accent')}
      </Heading>
      {mono ? (
        <p className="px-3 text-2xs text-muted-foreground">
          {translate(
            'research.figures.style.mono',
            'Print mono has no hue: emphasis is a darker gray and an ink outline'
          )}
        </p>
      ) : (
        <>
          <div
            className="flex flex-wrap items-center gap-1 px-3"
            role="group"
            aria-label={translate('research.figures.style.accent', 'Accent')}
          >
            {ACCENT_NAMES.map((name) => {
              const accent = figureStyle(current.name, name).accents[0]
              const chosen = current.accentName === name
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={chosen}
                  aria-label={translate('research.figures.style.accentNamed', 'Accent {{name}}', {
                    name
                  })}
                  title={name}
                  disabled={disabled}
                  className={cn(
                    'flex size-7 items-center justify-center rounded-lg border border-transparent transition-colors duration-(--duration-fast) hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
                    chosen && 'border-foreground/70 bg-accent'
                  )}
                  onClick={() => onPick({ style: current.name, accent: name })}
                >
                  <Swatch fill={accent.fill} stroke={accent.ink} />
                </button>
              )
            })}
          </div>
          <form
            className="flex items-center gap-2 px-3 pt-2"
            onSubmit={(event) => {
              event.preventDefault()
              if (hex) {
                onPick({ style: current.name, accent: hex })
                setDraft('')
              }
            }}
          >
            <Input
              aria-label={translate(
                'research.figures.style.customAria',
                'Custom accent, any hex color'
              )}
              placeholder={
                custom ?? translate('research.figures.style.customHint', 'Any color, e.g. #2f7d6d')
              }
              className="h-7 flex-1"
              value={draft}
              spellCheck={false}
              onChange={(event) => setDraft(event.target.value)}
            />
            <Button type="submit" size="xs" variant="outline" disabled={!hex || disabled}>
              {translate('research.figures.style.use', 'Use')}
            </Button>
          </form>
          {check ? (
            <div
              className="flex items-center gap-2 px-3 pt-2 text-2xs text-muted-foreground"
              aria-label={
                hex
                  ? translate(
                      'research.figures.style.wouldUseAria',
                      'Would use fill {{fill}}, heavy {{heavy}}, text {{text}}',
                      { fill: check.tint, heavy: check.strong, text: check.shade }
                    )
                  : translate(
                      'research.figures.style.usesAria',
                      'Uses fill {{fill}}, heavy {{heavy}}, text {{text}}',
                      { fill: check.tint, heavy: check.strong, text: check.shade }
                    )
              }
            >
              <span>
                {hex
                  ? translate('research.figures.style.wouldUse', 'Would use')
                  : translate('research.figures.style.uses', 'Uses')}
              </span>
              {(
                [
                  ['fill', translate('research.figures.style.partFill', 'fill'), check.tint],
                  ['heavy', translate('research.figures.style.partHeavy', 'heavy'), check.strong],
                  ['text', translate('research.figures.style.partText', 'text'), check.shade]
                ] as const
              ).map(([part, partLabel, color]) => (
                <span key={part} className="flex items-center gap-1">
                  <span
                    aria-hidden
                    className="size-3 rounded border border-border"
                    style={{ backgroundColor: color }}
                  />
                  {partLabel}
                </span>
              ))}
            </div>
          ) : null}
          <Notes notes={check?.notes ?? []} />
        </>
      )}
    </div>
  )
}

function Vision() {
  const vision = useFigureVision((state) => state.vision)
  return (
    <div>
      <Heading>{translate('research.figures.style.check', 'Check')}</Heading>
      <div
        className="grid grid-cols-2 gap-1 px-3"
        role="group"
        aria-label={translate('research.figures.style.colorCheck', 'Color check')}
      >
        {figureVisions().map((entry) => (
          <button
            key={entry.vision}
            type="button"
            aria-pressed={vision === entry.vision}
            aria-label={translate('research.figures.vision.chip', '{{name}} preview', {
              name: entry.label
            })}
            title={translate(
              'research.figures.style.visionTip',
              'Show the canvas {{detail}}; the figure is not changed',
              { detail: entry.detail }
            )}
            className="flex h-7 items-center justify-center rounded-lg border border-border px-3 text-xs transition-colors duration-(--duration-fast) hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-foreground/70 aria-pressed:bg-accent"
            onClick={() => setFigureVision(vision === entry.vision ? null : entry.vision)}
          >
            {entry.label}
          </button>
        ))}
      </div>
    </div>
  )
}

type Done = { recolored: number; kept: number; from: string; to: string }

function doneText(done: Done): string {
  return done.kept
    ? translate(
        'research.figures.style.doneKept',
        'Recolored {{count}} elements by role; {{kept}} you colored yourself kept. {{undo}} undoes.',
        {
          count: done.recolored,
          kept: done.kept,
          undo: UNDO,
          defaultValue_one:
            'Recolored {{count}} element by role; {{kept}} you colored yourself kept. {{undo}} undoes.'
        }
      )
    : translate(
        'research.figures.style.done',
        'Recolored {{count}} elements by role. {{undo}} undoes.',
        {
          count: done.recolored,
          undo: UNDO,
          defaultValue_one: 'Recolored {{count}} element by role. {{undo}} undoes.'
        }
      )
}

/**
 * The figure's paper colors: the colour study's presets drawn small, the accent (a swatch or any
 * hex, run through its rule), and grayscale and deuteranopia previews of the canvas. A pick
 * recolours the figure by role in one undo step and is recorded as the person's choice.
 */
export function ResearchFigureStylePanel(): React.JSX.Element {
  const paper = useFigurePaperStyle()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  if (!paper) {
    return (
      <p className="p-3 text-xs text-muted-foreground">
        {translate(
          'research.figures.style.noPage',
          'This figure has no page frame, so it has no paper style to change'
        )}
      </p>
    )
  }
  const current = figureStyle(paper.style, paper.accent, { panels: paper.panels })
  const pick = async (choice: PaperStyleChoice): Promise<void> => {
    const handle = useFigureEditorHandle.getState().handle
    if (!handle || busy) {
      return
    }
    setBusy(true)
    // Why: an edit from outside the canvas autosaves like the Inspector's.
    handle.noteUserInput()
    try {
      const result = await applyPaperStyle(handle.api, choice)
      setDone(
        result
          ? {
              recolored: result.recolored,
              kept: result.kept,
              from: current.name,
              to: result.style.name
            }
          : null
      )
    } finally {
      setBusy(false)
    }
  }
  const redraw =
    done && done.to !== done.from && (done.to === 'illustrative' || done.from === 'illustrative')
  return (
    <div className="scrollbar-sleek max-h-[min(640px,calc(100vh-140px))] overflow-y-auto pb-3">
      <div className="flex h-10 items-center gap-2 border-b border-border px-3">
        <span className="text-[13px] font-medium">
          {translate('research.figures.style.title', 'Paper colors')}
        </span>
        <span className="ml-auto truncate text-2xs text-muted-foreground">
          {chooserText(paper)}
        </span>
      </div>
      <Heading>{translate('research.figures.style.style', 'Style')}</Heading>
      <Presets current={current} disabled={busy} onPick={(choice) => void pick(choice)} />
      <Accents
        current={current}
        paper={paper}
        disabled={busy}
        onPick={(choice) => void pick(choice)}
      />
      <Vision />
      <p className="px-3 pt-3 text-2xs text-muted-foreground" role="status">
        {done
          ? doneText(done)
          : translate(
              'research.figures.style.help',
              'Recolors boxes, text and lines by role; colors you set yourself stay.'
            )}
        {redraw
          ? ` ${translate(
              'research.figures.style.redraw',
              'Only colors changed: ask the Figure agent to redraw it for the illustrative look (rounded type, tinted panels).'
            )}`
          : ''}
      </p>
    </div>
  )
}
