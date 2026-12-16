import { useState } from 'react'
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
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  figureSlug,
  type FigureSize
} from '../../../../research-harness/research-figures-model.mjs'
import { FIGURE_TEMPLATES, type FigureStart } from './research-figure-chat-send'
import { PAGE_WIDTHS, parseInches } from './research-figure-page-size'
import { figureStartChoices, figureStartSubmitLabel } from './research-figure-new-starts'
import { translate } from '@/i18n/i18n'

export type NewFigureRequest = {
  name: string
  slug: string
  size: FigureSize
  start: FigureStart
  description: string
  template: string
}

/** What the dialog opens with, e.g. an example prompt from the first-run page. */
export type NewFigureDraft = { start?: FigureStart; description?: string; name?: string }

const HEIGHTS: Record<string, number> = { single: 2, onehalf: 2.5, double: 2.5 }

type Props = {
  open: boolean
  folder: string | null
  /** File names of the figures already there, for the live duplicate check. */
  existing: ReadonlySet<string>
  draft: NewFigureDraft | null
  onOpenChange: (open: boolean) => void
  onOpenExisting: (slug: string) => void
  /** Resolves to an error message, or null once created (and the start sent). */
  onCreate: (request: NewFigureRequest) => Promise<string | null>
}

/** New figure: a name, where to start from, and the printed size. */
export function ResearchFigureNewDialog(props: Props): React.JSX.Element {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open ? <NewFigureForm {...props} /> : null}
    </Dialog>
  )
}

function NewFigureForm({
  folder,
  existing,
  draft,
  onOpenChange,
  onOpenExisting,
  onCreate
}: Props): React.JSX.Element {
  const [name, setName] = useState(draft?.name ?? '')
  const [start, setStart] = useState<FigureStart>(draft?.start ?? 'blank')
  const [description, setDescription] = useState(draft?.description ?? '')
  const [template, setTemplate] = useState(FIGURE_TEMPLATES[0].id)
  const [width, setWidth] = useState<string>('single')
  const [custom, setCustom] = useState({ width: '5.5', height: '3' })
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const slug = figureSlug(name)
  const named = name.trim().length > 0
  const duplicate = named && existing.has(slug)
  const preset = PAGE_WIDTHS.find((entry) => entry.id === width)
  const customSize = { width: parseInches(custom.width), height: parseInches(custom.height) }
  const size: FigureSize | null = preset
    ? { widthIn: preset.widthIn, heightIn: HEIGHTS[preset.id] ?? 2.5 }
    : customSize.width && customSize.height
      ? { widthIn: customSize.width, heightIn: customSize.height }
      : null
  // Why: with nothing described there is nothing to ask, so it makes a blank figure and no agent.
  const effectiveStart: FigureStart = start === 'describe' && !description.trim() ? 'blank' : start
  const missing = !named || !size || duplicate

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (missing || !size || creating) {
      return
    }
    setCreating(true)
    const failure = await onCreate({
      name: name.trim(),
      slug,
      size,
      start: effectiveStart,
      description,
      template
    })
    setCreating(false)
    setError(failure)
    if (!failure) {
      onOpenChange(false)
    }
  }

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>
          {translate('research.figures.ui.FigureNewDialog.f75ee683', 'New figure')}
        </DialogTitle>
        <DialogDescription>
          {translate(
            'research.figures.ui.FigureNewDialog.2b436c23',
            'The page is the printed size, so text keeps its point size in the paper.'
          )}
        </DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={(event) => void submit(event)}>
        <div className="space-y-2">
          <Label htmlFor="figure-name">
            {translate('research.figures.ui.FigureNewDialog.3a79d9e0', 'Name')}
          </Label>
          <Input
            id="figure-name"
            autoFocus
            value={name}
            placeholder="Method overview"
            aria-invalid={duplicate ? true : undefined}
            aria-describedby="figure-name-hint"
            onChange={(event) => setName(event.target.value)}
          />
          <div id="figure-name-hint" className="min-h-4 text-xs">
            {duplicate ? (
              <span role="alert" className="flex flex-wrap items-center gap-2 text-destructive">
                {translate(
                  'research.figures.newDialog.exists',
                  'A figure named {{slug}} already exists.',
                  {
                    slug
                  }
                )}
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-label={translate(
                    'research.figures.newDialog.openExistingAria',
                    'Open existing figure {{slug}}',
                    { slug }
                  )}
                  onClick={() => {
                    onOpenExisting(slug)
                    onOpenChange(false)
                  }}
                >
                  {translate('research.figures.ui.FigureNewDialog.4d3ec47a', 'Open existing')}
                </Button>
              </span>
            ) : named && folder && start !== 'plot' ? (
              <span className="text-muted-foreground">
                {translate(
                  'research.figures.newDialog.hintDrawn',
                  '{{path}}; it goes to the paper when you use it there',
                  { path: `${folder}/${slug}.excalidraw` }
                )}
              </span>
            ) : named && folder ? (
              <span className="text-muted-foreground">
                {translate(
                  'research.figures.newDialog.hintPlot',
                  '{{script}}, drawn as {{pdf}}; it goes to the paper when you use it there',
                  { script: `${folder}/src/${slug}.plot.py`, pdf: `${slug}.pdf` }
                )}
              </span>
            ) : null}
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">
            {translate('research.figures.ui.FigureNewDialog.8ae92c73', 'Start from')}
          </legend>
          <div
            role="radiogroup"
            aria-label={translate('research.figures.ui.FigureNewDialog.8ae92c73', 'Start from')}
            className="grid grid-cols-3 gap-2"
          >
            {figureStartChoices().map((entry) => {
              const Icon = entry.icon
              const checked = start === entry.id
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  aria-label={entry.label}
                  className={cn(
                    'press-scale flex flex-col items-start gap-2 rounded-lg border border-border px-3 py-3 text-left hover:bg-accent/60',
                    checked && 'border-foreground/70 bg-accent/60 hover:bg-accent/60'
                  )}
                  onClick={() => setStart(entry.id)}
                >
                  <Icon
                    className={cn('size-4 text-muted-foreground', checked && 'text-foreground')}
                    aria-hidden
                  />
                  <span className="text-[13px] leading-tight font-medium">{entry.label}</span>
                  <span className="text-xs leading-snug text-muted-foreground">{entry.detail}</span>
                </button>
              )
            })}
          </div>
        </fieldset>
        {start === 'describe' || start === 'plot' ? (
          <div className="space-y-2">
            <Label htmlFor="figure-description">
              {translate('research.figures.ui.FigureNewDialog.7aeef785', 'What should it show?')}
            </Label>
            <Textarea
              id="figure-description"
              rows={3}
              value={description}
              placeholder={
                start === 'plot'
                  ? translate(
                      'research.figures.ui.FigureNewDialog.29dd7eb7',
                      'e.g. ODE vs SDE sample paths from noise to the data, side by side'
                    )
                  : translate(
                      'research.figures.ui.FigureNewDialog.0c06dbac',
                      'e.g. a student and an EMA teacher meeting at a loss, image patches on the left'
                    )
              }
              onChange={(event) => setDescription(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {start === 'plot'
                ? translate(
                    'research.figures.ui.FigureNewDialog.4e6583d4',
                    'Leave this empty to plot results from the Runs'
                  )
                : translate(
                    'research.figures.ui.FigureNewDialog.b316e9a7',
                    'Leave this empty to start from a blank page without the agent'
                  )}
            </p>
          </div>
        ) : null}
        {start === 'template' ? (
          <div className="space-y-2">
            <Label htmlFor="figure-template">
              {translate('research.figures.ui.FigureNewDialog.3c06258a', 'Template')}
            </Label>
            <select
              id="figure-template"
              value={template}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              onChange={(event) => setTemplate(event.target.value)}
            >
              {FIGURE_TEMPLATES.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}: {entry.detail}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">
            {translate('research.figures.ui.FigureNewDialog.56a9d528', 'Size')}
          </legend>
          <div
            role="radiogroup"
            aria-label={translate('research.figures.ui.FigureNewDialog.cb63163c', 'Figure size')}
            className="flex flex-wrap items-center gap-2"
          >
            {[
              ...PAGE_WIDTHS,
              {
                id: 'custom',
                label: translate('research.figures.ui.FigureNewDialog.64af4ac4', 'Custom'),
                widthIn: 0
              }
            ].map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="radio"
                aria-checked={width === entry.id}
                aria-label={
                  entry.id === 'custom'
                    ? translate('research.figures.newDialog.customSize', 'Custom size')
                    : translate('research.figures.newDialog.columnAria', '{{label}} column', {
                        label: entry.label
                      })
                }
                className={cn(
                  'h-7 rounded-lg border border-border px-3 text-xs transition-colors duration-(--duration-fast) hover:bg-accent',
                  width === entry.id && 'border-foreground/70 bg-accent'
                )}
                onClick={() => setWidth(entry.id)}
              >
                {entry.label}
                {entry.widthIn ? (
                  <span className="ml-1 text-muted-foreground">
                    {entry.widthIn} × {HEIGHTS[entry.id]} in
                  </span>
                ) : null}
              </button>
            ))}
            {width === 'custom' ? (
              <span className="flex items-center gap-1 text-xs">
                <Input
                  aria-label={translate(
                    'research.figures.ui.FigureNewDialog.5b2f7220',
                    'Width in inches'
                  )}
                  className="h-7 w-16"
                  value={custom.width}
                  onChange={(event) => setCustom({ ...custom, width: event.target.value })}
                />
                ×
                <Input
                  aria-label={translate(
                    'research.figures.ui.FigureNewDialog.b8a6942b',
                    'Height in inches'
                  )}
                  className="h-7 w-16"
                  value={custom.height}
                  onChange={(event) => setCustom({ ...custom, height: event.target.value })}
                />
                in
              </span>
            ) : null}
          </div>
        </fieldset>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {translate('research.figures.ui.FigureNewDialog.343324fc', 'Cancel')}
          </Button>
          <Button type="submit" disabled={missing || creating}>
            {creating
              ? translate('research.figures.newDialog.creating', 'Creating…')
              : figureStartSubmitLabel(effectiveStart)}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
