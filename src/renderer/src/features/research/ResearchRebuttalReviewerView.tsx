import { useEffect, useRef, useState } from 'react'
import { Bot, Lightbulb, Loader2, MessageCirclePlus, MoreHorizontal, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  reviewerDisplayName,
  planReviewerReplies
} from '../../../../research-harness/research-rebuttal-assemble.mjs'
import type { RebuttalReviewer } from '../../../../research-harness/research-rebuttal-model.mjs'
import { ResearchRebuttalAnswerRow } from './ResearchRebuttalAnswerRow'
import { ResearchRebuttalFollowUpDialog } from './ResearchRebuttalFollowUpDialog'
import { ResearchRebuttalFollowUpRound } from './ResearchRebuttalFollowUpRound'
import { ResearchRebuttalPredictions } from './ResearchRebuttalPredictions'
import {
  RebuttalContextMenu,
  RebuttalDropdownEntries,
  reviewerCopyEntries,
  type RebuttalMenuEntry
} from './ResearchRebuttalMenus'
import { ResearchRebuttalTurnChips } from './ResearchRebuttalTurnChips'
import { CharMeter } from './ResearchRebuttalOutputCard'
import { useRebuttalTurns, REBUTTAL_TURN_ACTIVE } from './research-rebuttal-turns'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import {
  openPredictions,
  reviewerAnswers,
  reviewerProgress,
  reviewerRounds
} from './research-rebuttal-view'
import { predictionIsStale } from '../../../../research-harness/research-rebuttal-records.mjs'
import type { RebuttalAnswer } from './research-rebuttal-view'
import type { RebuttalActions } from './use-research-rebuttal-actions'
import { cn } from '@/lib/utils'
import { NOTICE_CARD } from './research-surface-classes'

type Props = {
  snapshot: RebuttalSnapshot
  reviewer: RebuttalReviewer
  readOnly: boolean
  stacked: boolean
  actions: RebuttalActions
  onEditReview: () => void
  onOpenDebate: () => void
}

/** Everything for one reviewer: their concerns next to the replies, round by round. */
export function ResearchRebuttalReviewerView({
  snapshot,
  reviewer,
  readOnly,
  stacked,
  actions,
  onEditReview,
  onOpenDebate
}: Props): React.JSX.Element {
  const { bundle } = snapshot
  const progress = reviewerProgress(snapshot, reviewer.id)
  const rounds = reviewerRounds(bundle, reviewer.id)
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const actor = `reviewer:${reviewer.id}` as const
  const predicting = useRebuttalTurns((state) => {
    const turn = state.turns[actor]
    return Boolean(
      turn && turn.request.startsWith('Predict') && REBUTTAL_TURN_ACTIVE.has(turn.phase)
    )
  })
  const followUps = snapshot.followUps.filter((entry) => entry.reviewer === reviewer.id)
  const predictions = openPredictions(snapshot, reviewer.id)
  const predictionsSection = useRef<HTMLDivElement | null>(null)
  const scrollToPredictions = (): void =>
    predictionsSection.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  // Why: a finished prediction arrives below the replies; bring it into view when it lands.
  const wasPredicting = useRef(false)
  const hasPredictions = predictions.length > 0
  useEffect(() => {
    if (wasPredicting.current && !predicting && hasPredictions) {
      scrollToPredictions()
    }
    wasPredicting.current = predicting
  }, [predicting, hasPredictions])
  const facts = [
    reviewer.rating
      ? translate('research.rebuttal.finish.score', 'Score {{rating}}', { rating: reviewer.rating })
      : null,
    reviewer.confidence
      ? translate('research.rebuttal.finish.confidence', 'Confidence {{confidence}}', {
          confidence: reviewer.confidence
        })
      : null,
    reviewer.source === 'openreview'
      ? 'OpenReview'
      : translate('research.rebuttal.reviewer.pasted', 'Pasted')
  ].filter(Boolean)

  async function run(task: () => Promise<string | null>): Promise<void> {
    setError(await task())
  }

  // Why one list: the ⋯ menu and right-click on the header always offer the same things.
  const entries: RebuttalMenuEntry[] = [
    ...reviewerCopyEntries(snapshot, reviewer.id, progress.drafted),
    ...(readOnly
      ? []
      : [
          {
            id: 'add-round',
            label: translate('research.rebuttal.reviewer.addRound', 'Add a new round…'),
            icon: MessageCirclePlus,
            separated: true,
            onSelect: () => setFollowUpOpen(true)
          },
          {
            id: 'edit-review',
            label: translate('research.rebuttal.reviewer.editReview', 'Edit this review…'),
            icon: Pencil,
            onSelect: onEditReview
          }
        ])
  ]

  return (
    <section
      aria-label={translate('research.rebuttal.reviewer.ariaLabel', 'Reviewer {{id}}', {
        id: reviewer.id
      })}
      className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto"
    >
      <RebuttalContextMenu entries={entries}>
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 bg-background/90 px-4 pt-2 pb-3 backdrop-blur-md supports-[backdrop-filter]:bg-background/80">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 className="truncate text-[15px] font-medium">{reviewerDisplayName(reviewer)}</h2>
              <span className="truncate text-xs text-muted-foreground">{facts.join(' · ')}</span>
            </div>
            {!progress.total ? null : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
                <span>
                  {translate(
                    'research.rebuttal.reviewer.progress',
                    '{{ready}}/{{total}} ready · {{drafted}}/{{total}} written',
                    { ready: progress.ready, drafted: progress.drafted, total: progress.total }
                  )}
                </span>
                {progress.waiting ? (
                  <span>
                    {translate(
                      'research.rebuttal.finish.suggestionsWaiting',
                      '{{count}} agent suggestions waiting',
                      {
                        count: progress.waiting,
                        defaultValue_one: '{{count}} agent suggestion waiting'
                      }
                    )}
                  </span>
                ) : null}
                <span className="w-44 max-w-full">
                  <CharMeter
                    chars={progress.chars}
                    limit={progress.limit}
                    perComment={progress.perComment}
                  />
                </span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {predictions.length ? (
              <Button size="xs" variant="ghost" onClick={scrollToPredictions}>
                <Lightbulb aria-hidden />{' '}
                {predictions.some((prediction) => predictionIsStale(bundle, prediction))
                  ? translate(
                      'research.rebuttal.reviewer.predictedChanged',
                      '{{count}} predicted next · changed',
                      { count: predictions.length }
                    )
                  : translate('research.rebuttal.answer.predicted', '{{count}} predicted next', {
                      count: predictions.length
                    })}
              </Button>
            ) : null}
            <ResearchRebuttalTurnChips actor={actor} />
            <ResearchRebuttalTurnChips actor="author" />
            {!readOnly ? (
              <>
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={!progress.total}
                  onClick={() =>
                    void run(() =>
                      actions.askAgent({
                        kind: 'draft',
                        scope: { kind: 'reviewer', reviewerId: reviewer.id }
                      })
                    )
                  }
                >
                  <Bot aria-hidden />{' '}
                  {translate(
                    'research.rebuttal.reviewer.draftReplies',
                    "Draft {{reviewer}}'s replies",
                    {
                      reviewer: reviewer.id
                    }
                  )}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={predicting || !progress.drafted}
                  title={
                    progress.drafted
                      ? translate(
                          'research.rebuttal.reviewer.predictTitle',
                          "Ask this reviewer's simulated agent what it would raise next"
                        )
                      : translate('research.rebuttal.reviewer.writeFirst', 'Write a reply first')
                  }
                  onClick={() => {
                    onOpenDebate()
                    void run(() => actions.askReviewer(reviewer.id, 'predict'))
                  }}
                >
                  {predicting ? (
                    <Loader2 className="animate-spin" aria-hidden />
                  ) : (
                    <Lightbulb aria-hidden />
                  )}
                  {translate('research.rebuttal.reviewer.predict', 'Predict next concerns')}
                </Button>
              </>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={translate('research.rebuttal.answer.moreFor', 'More for {{label}}', {
                    label: reviewer.id
                  })}
                >
                  <MoreHorizontal aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <RebuttalDropdownEntries entries={entries} />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {error ? (
            <p role="alert" className="w-full text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </header>
      </RebuttalContextMenu>
      <div className="space-y-5 px-4 pt-2 pb-16">
        {progress.total === 0 && !bundle.points.some((point) => point.reviewer === reviewer.id) ? (
          <div className={cn(NOTICE_CARD, 'p-6 text-center')}>
            <p className="text-sm font-medium">
              {translate('research.rebuttal.reviewer.noConcerns', 'No concerns split out yet')}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted-foreground">
              {translate(
                'research.rebuttal.reviewer.noConcernsHint',
                'Let the agent split this review into concerns and group the ones reviewers share, or select a sentence in the review on the right and add it yourself.'
              )}
            </p>
            {readOnly ? null : (
              <Button
                size="sm"
                className="mt-3"
                onClick={() => void run(() => actions.askAgent({ kind: 'split' }))}
              >
                <Bot aria-hidden />{' '}
                {translate(
                  'research.rebuttal.reviewer.splitReviews',
                  'Split the reviews into concerns'
                )}
              </Button>
            )}
          </div>
        ) : null}
        {rounds.map((round) => {
          const answers = reviewerAnswers(bundle, reviewer.id, round)
          const plan = planReviewerReplies(bundle, { round })
          const followUp = followUps.find((entry) => entry.round === round)
          const rowPredictions = (answer: RebuttalAnswer) => {
            const own = predictions.filter(
              (prediction) => answer.cluster && prediction.trigger.cluster === answer.cluster.id
            )
            return own.length
              ? {
                  count: own.length,
                  stale: own.some((prediction) => predictionIsStale(bundle, prediction))
                }
              : null
          }
          return (
            <div key={round} className="space-y-3">
              {round > 1 ? (
                <ResearchRebuttalFollowUpRound
                  round={round}
                  followUp={followUp}
                  canSplit={!answers.length && !readOnly}
                  onSplit={() =>
                    void run(() =>
                      actions.askAgent({ kind: 'split', reviewerId: reviewer.id, round })
                    )
                  }
                />
              ) : null}
              {answers.map((answer) => {
                const home =
                  answer.cluster && bundle.meta.assembly.shared === 'reviewer'
                    ? plan.home.get(answer.cluster.id)
                    : undefined
                return (
                  <ResearchRebuttalAnswerRow
                    key={answer.points[0]?.id ?? answer.label}
                    snapshot={snapshot}
                    reviewerId={reviewer.id}
                    answer={
                      round > 1
                        ? {
                            ...answer,
                            label: translate(
                              'research.rebuttal.reviewer.roundLabel',
                              'Round {{round}} {{label}}',
                              { round, label: answer.label }
                            )
                          }
                        : answer
                    }
                    readOnly={readOnly}
                    stacked={stacked}
                    homeReviewer={
                      home && home.reviewer.id !== reviewer.id
                        ? {
                            id: home.reviewer.id,
                            name: reviewerDisplayName(home.reviewer),
                            answer: home.label
                          }
                        : null
                    }
                    actions={actions}
                    predicted={rowPredictions(answer)}
                    onShowPredictions={scrollToPredictions}
                    budget={
                      round === 1
                        ? {
                            chars: progress.chars,
                            limit: progress.limit,
                            perComment: progress.perComment
                          }
                        : null
                    }
                  />
                )
              })}
            </div>
          )
        })}
        {followUps
          .filter((entry) => !rounds.includes(entry.round))
          .map((followUp) => (
            <ResearchRebuttalFollowUpRound
              key={followUp.round}
              round={followUp.round}
              followUp={followUp}
              canSplit={!readOnly}
              onSplit={() =>
                void run(() =>
                  actions.askAgent({
                    kind: 'split',
                    reviewerId: reviewer.id,
                    round: followUp.round
                  })
                )
              }
            />
          ))}
        <div ref={predictionsSection} className="scroll-mt-2" />
        <ResearchRebuttalPredictions
          snapshot={snapshot}
          reviewerId={reviewer.id}
          readOnly={readOnly}
          actions={actions}
        />
      </div>
      <ResearchRebuttalFollowUpDialog
        reviewer={reviewer}
        open={followUpOpen}
        onOpenChange={setFollowUpOpen}
        onAdd={(text) => actions.addFollowUp(reviewer.id, text)}
      />
    </section>
  )
}
