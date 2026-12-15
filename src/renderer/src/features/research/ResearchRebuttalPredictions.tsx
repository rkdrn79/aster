import { useState } from 'react'
import { AlertTriangle, ListPlus, Lightbulb, PenLine, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import {
  predictionIsStale,
  type RebuttalPrediction
} from '../../../../research-harness/research-rebuttal-records.mjs'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import { openPredictions } from './research-rebuttal-view'
import type { RebuttalActions } from './use-research-rebuttal-actions'
import { RAISED_CARD } from './research-surface-classes'

function likelihoodLabel(likelihood: RebuttalPrediction['likelihood']): string {
  switch (likelihood) {
    case 'high':
      return translate('research.rebuttal.predictions.likely', 'Likely')
    case 'medium':
      return translate('research.rebuttal.predictions.possible', 'Possible')
    case 'low':
      return translate('research.rebuttal.predictions.unlikely', 'Unlikely')
  }
}

function PredictionCard({
  prediction,
  snapshot,
  readOnly,
  actions
}: {
  prediction: RebuttalPrediction
  snapshot: RebuttalSnapshot
  readOnly: boolean
  actions: RebuttalActions
}): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const stale = predictionIsStale(snapshot.bundle, prediction)
  const cluster = prediction.trigger.cluster

  async function run(task: () => Promise<string | null>): Promise<void> {
    setBusy(true)
    setError(await task())
    setBusy(false)
  }

  return (
    <article
      aria-label={translate('research.rebuttal.predictions.cardAria', 'Predicted concern {{id}}', {
        id: prediction.id
      })}
      className={cn(
        RAISED_CARD,
        'space-y-2 p-3',
        stale &&
          'bg-transparent shadow-none ring-0 outline-1 -outline-offset-1 outline-border outline-dashed'
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-2xs text-muted-foreground">
        <span
          className={cn(
            'rounded px-1 py-px font-medium',
            prediction.likelihood === 'high'
              ? 'bg-foreground text-background'
              : 'bg-muted text-foreground'
          )}
        >
          {likelihoodLabel(prediction.likelihood)}
        </span>
        {prediction.trigger.point ? (
          <span className="font-mono">{prediction.trigger.point}</span>
        ) : null}
        {cluster ? <span className="font-mono">{cluster}</span> : null}
        {stale ? (
          <span className="inline-flex items-center gap-1 text-status-warning">
            <AlertTriangle className="size-4" aria-hidden />{' '}
            {translate(
              'research.rebuttal.predictions.stale',
              'Reply changed since this was predicted'
            )}
          </span>
        ) : null}
        {prediction.status === 'handed-off' ? (
          <span>
            {translate('research.rebuttal.predictions.handedOff', 'Sent to the Rebuttal agent')}
          </span>
        ) : null}
      </div>
      <p className="text-sm leading-5">{prediction.concern}</p>
      <p className="text-xs leading-5 text-muted-foreground">
        <span className="font-medium text-foreground">
          {translate('research.rebuttal.predictions.why', 'Why.')}{' '}
        </span>
        {prediction.why}
        {prediction.trigger.quote ? ` “${prediction.trigger.quote}”` : ''}
      </p>
      <p className="text-xs leading-5 text-muted-foreground">
        <span className="font-medium text-foreground">
          {translate('research.rebuttal.predictions.preempt', 'Pre-empt.')}{' '}
        </span>
        {prediction.preempt}
      </p>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {readOnly ? null : (
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => void run(() => actions.dismissPrediction(prediction.id))}
          >
            <X aria-hidden /> {translate('research.rebuttal.predictions.dismiss', 'Dismiss')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => void run(() => actions.convertPrediction(prediction.id))}
          >
            <ListPlus aria-hidden />{' '}
            {translate('research.rebuttal.predictions.convert', 'Address as a concern')}
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={busy || !cluster}
            title={
              cluster
                ? undefined
                : translate(
                    'research.rebuttal.predictions.notTied',
                    'This one is not tied to a reply; address it as a concern.'
                  )
            }
            onClick={() => void run(() => actions.strengthen(prediction.id))}
          >
            <PenLine aria-hidden />{' '}
            {translate('research.rebuttal.predictions.strengthen', 'Strengthen the reply')}
          </Button>
        </div>
      )}
    </article>
  )
}

type Props = {
  snapshot: RebuttalSnapshot
  reviewerId: string
  readOnly: boolean
  actions: RebuttalActions
}

/** What the simulated reviewer expects to raise next, with the person's decision on each. */
export function ResearchRebuttalPredictions({
  snapshot,
  reviewerId,
  readOnly,
  actions
}: Props): React.JSX.Element | null {
  const predictions = openPredictions(snapshot, reviewerId)
  const dismissed = snapshot.predictions.filter(
    (entry) => entry.reviewer === reviewerId && entry.status === 'dismissed'
  ).length
  if (!predictions.length && !dismissed) {
    return null
  }
  return (
    <section
      aria-label={translate(
        'research.rebuttal.predictions.sectionAria',
        'Predicted next concerns of {{reviewer}}',
        { reviewer: reviewerId }
      )}
      className="space-y-2"
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <Lightbulb className="size-4 text-muted-foreground" aria-hidden />
        <h3 className="font-medium">
          {translate('research.rebuttal.predictions.heading', 'What {{reviewer}} may raise next', {
            reviewer: reviewerId
          })}
        </h3>
        <span className="text-muted-foreground">
          {translate(
            'research.rebuttal.predictions.simulated',
            "Simulated from {{reviewer}}'s review, not the real reviewer.",
            { reviewer: reviewerId }
          )}
        </span>
        {dismissed ? (
          <span className="ml-auto text-2xs text-muted-foreground">
            {translate('research.rebuttal.predictions.dismissed', '{{count}} dismissed', {
              count: dismissed
            })}
          </span>
        ) : null}
      </header>
      {predictions.map((prediction) => (
        <PredictionCard
          key={prediction.id}
          prediction={prediction}
          snapshot={snapshot}
          readOnly={readOnly}
          actions={actions}
        />
      ))}
    </section>
  )
}
