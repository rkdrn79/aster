import { translate } from '@/i18n/i18n'
import type {
  ResearchPairwiseVerdict,
  ResearchSingleVerdict
} from '../../../../shared/research/research-sample-ratings'
import { choiceForVerdict, type ABChoice } from './research-sample-rating-blind'
import { isPairwiseVerdict, isSingleVerdict, sampleJudgments } from './research-sample-rating-index'
import { AgentJudgmentLine, RatingTagsField, VerdictButtons } from './research-sample-rating-panel'
import type { RatableRun } from './research-sample-rating-runs'
import { ratingUnitKey, type SampleRatingSession } from './research-sample-rating-session'

function singleOptions(): { value: ResearchSingleVerdict; label: string }[] {
  return [
    { value: 'good', label: translate('research.rating.good', 'Good') },
    { value: 'bad', label: translate('research.rating.bad', 'Bad') },
    { value: 'unsure', label: translate('research.rating.unsure', 'Unsure') }
  ]
}

function pairwiseLabel(verdict: ResearchPairwiseVerdict): string {
  switch (verdict) {
    case 'a':
      return translate('research.rating.aBetter', 'A better')
    case 'b':
      return translate('research.rating.bBetter', 'B better')
    case 'tie':
      return translate('research.rating.tie', 'Tie')
  }
}

/** Good / bad / unsure and tags for one Run's output of the sample. */
export function SingleRatingControls({
  session,
  entry,
  sampleId
}: {
  session: SampleRatingSession
  entry: RatableRun
  sampleId: string
}): React.JSX.Element {
  const judgments = sampleJudgments(session.index, sampleId, entry.ref, null)
  const unitKey = ratingUnitKey(sampleId, entry.ref, null)
  const current =
    judgments.user && isSingleVerdict(judgments.user.verdict) ? judgments.user.verdict : null
  return (
    <div className="mt-3 space-y-2 border-t border-border pt-3">
      <VerdictButtons
        label={translate('research.rating.rateRun', 'Rate {{name}}', { name: entry.run.name })}
        options={singleOptions()}
        current={current}
        disabled={session.saving}
        onChoose={(verdict) => session.rateSingle(entry, verdict)}
      />
      <RatingTagsField
        id={`rating-tags-${entry.run.id}`}
        value={session.tagsValue(unitKey, judgments.user?.tags ?? [])}
        onChange={(value) => session.setTagsValue(unitKey, value)}
      />
      <AgentJudgmentLine
        agent={judgments.agent}
        user={judgments.user}
        verdictLabel={(verdict) => verdict}
      />
    </div>
  )
}

/** A / B / tie for the shown pair; in blind mode the choices name sides, not Runs. */
export function PairwiseRatingControls({
  session,
  sampleId
}: {
  session: SampleRatingSession
  sampleId: string
}): React.JSX.Element | null {
  const { pair, blind, swapped, pairJudgments, userPairVerdict } = session
  if (!pair) {
    return null
  }
  const unitKey = ratingUnitKey(sampleId, pair.baseline.ref, pair.candidate.ref)
  const options: { value: ABChoice; label: string; shortcut: string }[] = [
    {
      value: 'left',
      label: blind
        ? translate('research.rating.output1Better', 'Output 1 better')
        : translate('research.rating.aBetter', 'A better'),
      shortcut: '1'
    },
    {
      value: 'right',
      label: blind
        ? translate('research.rating.output2Better', 'Output 2 better')
        : translate('research.rating.bBetter', 'B better'),
      shortcut: '2'
    },
    { value: 'tie', label: translate('research.rating.tie', 'Tie'), shortcut: '3' }
  ]
  return (
    <div className="space-y-2">
      <VerdictButtons
        label={translate('research.rating.whichBetter', 'Which output is better?')}
        options={options}
        current={userPairVerdict ? choiceForVerdict(userPairVerdict, swapped) : null}
        disabled={session.saving}
        onChoose={session.choose}
      />
      <RatingTagsField
        id="rating-tags-ab"
        value={session.tagsValue(unitKey, pairJudgments.user?.tags ?? [])}
        onChange={(value) => session.setTagsValue(unitKey, value)}
      />
      {/* Why: a visible agent verdict would anchor a blind judgment. */}
      {blind ? null : (
        <AgentJudgmentLine
          agent={pairJudgments.agent}
          user={pairJudgments.user}
          verdictLabel={(verdict) =>
            isPairwiseVerdict(verdict) ? pairwiseLabel(verdict) : verdict
          }
        />
      )}
    </div>
  )
}
