import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'

type Props = {
  /** Elements both you and the agent changed; yours are kept unless a review takes the agent's. */
  overlaps: number
  invalid: string[] | null
  error: string | null
  areaMode: boolean
  onReview: () => void
}

/** The messages above the canvas: overlapping agent edits, a bad file, a hint. */
export function ResearchFigureConflictBanner({
  overlaps,
  invalid,
  error,
  areaMode,
  onReview
}: Props): React.JSX.Element | null {
  if (overlaps) {
    return (
      <div
        role="alert"
        className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-muted/60 px-3 py-2 text-xs"
      >
        <span className="font-medium">
          {translate(
            'research.figures.conflict.title',
            'The agent changed this figure while you edited it'
          )}
        </span>
        <span className="text-muted-foreground">
          {translate(
            'research.figures.conflict.body',
            'The rest is merged; on {{count}} elements you both changed, your version is kept and the agent is told.',
            {
              count: overlaps,
              defaultValue_one:
                'The rest is merged; on {{count}} element you both changed, your version is kept and the agent is told.'
            }
          )}
        </span>
        <Button size="xs" variant="outline" className="ml-auto" onClick={onReview}>
          {translate('research.figures.ui.FigureConflictBanner.0fce079c', 'Review')}
        </Button>
      </div>
    )
  }
  if (invalid?.length) {
    return (
      <p
        role="alert"
        className="shrink-0 border-b border-border px-3 py-2 text-xs text-status-warning"
      >
        {translate(
          'research.figures.conflict.invalid',
          'The file on disk does not open yet, so the canvas keeps the last good version: {{reason}}',
          { reason: invalid[0] }
        )}
      </p>
    )
  }
  if (error) {
    return (
      <p
        role="alert"
        className="shrink-0 border-b border-border px-3 py-2 text-xs text-destructive"
      >
        {error}
      </p>
    )
  }
  if (areaMode) {
    return (
      <p
        role="status"
        className="shrink-0 border-b border-border px-3 py-2 text-xs text-muted-foreground"
      >
        {translate(
          'research.figures.ui.FigureConflictBanner.d419263a',
          'Drag over the part of the figure the agent should fill'
        )}
      </p>
    )
  }
  return null
}

/** Instead of the canvas: the file could not be read, does not open yet, or is still loading. */
export function ResearchFigureNotReady({
  error,
  issues
}: {
  error: string | null
  issues: readonly string[]
}): React.JSX.Element {
  if (error) {
    return (
      <p role="alert" className="p-6 text-sm text-destructive">
        {error}
      </p>
    )
  }
  if (issues.length) {
    return (
      <div role="alert" className="space-y-1 p-6 text-sm">
        <p className="font-medium">
          {translate(
            'research.figures.ui.FigureConflictBanner.78782bdd',
            'This figure file does not open yet'
          )}
        </p>
        {issues.slice(0, 8).map((issue) => (
          <p key={issue} className="text-xs text-muted-foreground">
            {issue}
          </p>
        ))}
        <p className="text-xs text-muted-foreground">
          {translate(
            'research.figures.conflict.askCheck',
            'Ask the agent to run `figures check` and fix it'
          )}
        </p>
      </div>
    )
  }
  return (
    <p role="status" className="p-6 text-sm text-muted-foreground">
      {translate('research.figures.ui.FigureConflictBanner.6eddec29', 'Opening figure…')}
    </p>
  )
}
