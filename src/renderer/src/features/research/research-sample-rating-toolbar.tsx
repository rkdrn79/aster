import { translate } from '@/i18n/i18n'
import { Button } from '@/components/ui/button'
import { SAMPLE_RATING_FILTERS, type SampleRatingFilter } from './research-sample-rating-index'
import { PairwiseRatingSummary, SingleRatingSummary } from './research-sample-rating-panel'
import type { RatingMode, SampleRatingSession } from './research-sample-rating-session'

function ratingModes(): { value: RatingMode; label: string }[] {
  return [
    { value: 'view', label: translate('research.rating.mode.view', 'Side by side') },
    { value: 'single', label: translate('research.rating.mode.single', 'Rate each') },
    { value: 'ab', label: 'A/B' }
  ]
}

function filterLabel(filter: SampleRatingFilter): string {
  switch (filter) {
    case 'all':
      return translate('research.rating.filter.all', 'All')
    case 'unrated':
      return translate('research.rating.filter.unrated', 'Unrated by me')
    case 'disagreements':
      return translate('research.rating.filter.disagreements', 'User–agent disagreements')
    case 'bad':
      return translate('research.rating.filter.bad', 'Rated bad')
  }
}

/** Mode, A/B pair and blind switch, sample filters, and the rating summary with n. */
export function SampleRatingToolbar({
  session
}: {
  session: SampleRatingSession
}): React.JSX.Element {
  const { activeMode, pair, ratable, ratings } = session
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {translate('research.rating.mode.label', 'Mode')}
        </span>
        {ratingModes().map((option) => (
          <Button
            key={option.value}
            size="sm"
            variant={activeMode === option.value ? 'secondary' : 'outline'}
            aria-pressed={activeMode === option.value}
            disabled={
              (option.value === 'single' && !ratable.length) ||
              (option.value === 'ab' && !session.candidate)
            }
            onClick={() => session.setMode(option.value)}
          >
            {option.label}
          </Button>
        ))}
        {pair ? (
          <>
            <label className="ml-2 text-sm text-muted-foreground" htmlFor="rating-candidate">
              B
            </label>
            <select
              id="rating-candidate"
              value={pair.candidate.run.id}
              onChange={(event) => session.setCandidateId(event.target.value)}
              className="rounded-md border border-border bg-background px-2 py-1 text-sm"
            >
              {session.candidates.map((entry) => (
                <option key={entry.run.id} value={entry.run.id}>
                  {entry.run.name}
                </option>
              ))}
            </select>
            <span className="text-sm text-muted-foreground">
              {translate('research.rating.againstA', 'against A: {{name}}', {
                name: pair.baseline.run.name
              })}
            </span>
            <Button
              size="sm"
              variant={session.blind ? 'secondary' : 'outline'}
              aria-pressed={session.blind}
              onClick={() => session.setBlind((value) => !value)}
            >
              {translate('research.rating.blind', 'Blind')}
            </Button>
          </>
        ) : null}
      </div>
      {!ratable.length ? (
        <p className="text-xs text-muted-foreground">
          {translate(
            'research.rating.needsCatalog',
            'Rating needs Runs from a local research/ catalog project; these Runs stay side by side.'
          )}
        </p>
      ) : pair && pair.baseline.run.id !== session.baselineRunId ? (
        <p className="text-xs text-muted-foreground">
          {translate(
            'research.rating.baselineNotCatalog',
            'The baseline is not a catalog Run, so A is {{name}}.',
            {
              name: pair.baseline.run.name
            }
          )}
        </p>
      ) : null}
      {session.scope ? (
        <>
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-sm text-muted-foreground">
              {translate('research.rating.show', 'Show')}
            </span>
            {SAMPLE_RATING_FILTERS.map((value) => (
              <Button
                key={value}
                size="xs"
                variant={session.filter === value ? 'secondary' : 'ghost'}
                aria-pressed={session.filter === value}
                onClick={() => session.setFilter(value)}
              >
                {filterLabel(value)}
              </Button>
            ))}
          </div>
          {pair ? (
            <PairwiseRatingSummary
              summary={ratings.summaries.ab ?? null}
              candidateName={pair.candidate.run.name}
              baselineName={pair.baseline.run.name}
            />
          ) : (
            <SingleRatingSummary
              rows={ratable.map((entry) => ({
                ref: entry.ref,
                name: entry.run.name,
                summary: ratings.summaries[entry.ref] ?? null
              }))}
            />
          )}
          {ratings.error ? (
            <p role="alert" className="text-xs text-destructive">
              {translate('research.rating.unavailable', 'Ratings unavailable: {{error}}', {
                error: ratings.error
              })}
            </p>
          ) : null}
        </>
      ) : null}
    </>
  )
}
