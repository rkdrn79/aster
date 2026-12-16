import { useState } from 'react'
import { Bot, Loader2, MoreHorizontal, PenLine } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { translate } from '@/i18n/i18n'
import type { RebuttalReplyAuthor } from '../../../../research-harness/research-rebuttal-model.mjs'
import type { RebuttalPaperChange } from '../../../../research-harness/research-rebuttal-records.mjs'
import {
  charsOverLimit,
  type RebuttalCharLimit
} from '../../../../research-harness/research-rebuttal-venues.mjs'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import { useRebuttalSlotBusy } from './research-rebuttal-turns'
import type { RebuttalAnswer } from './research-rebuttal-view'
import { ResearchRebuttalConcernColumn } from './ResearchRebuttalConcernColumn'
import { ResearchRebuttalDraftField } from './ResearchRebuttalDraftField'
import { RebuttalContextMenu, RebuttalDropdownEntries } from './ResearchRebuttalMenus'
import { charLimitNote } from './ResearchRebuttalOutputCard'
import { ResearchRebuttalPaperChangeCard } from './ResearchRebuttalPaperChangeCard'
import { ResearchRebuttalProposalSlot } from './ResearchRebuttalProposalSlot'
import { ResearchRebuttalReviseButton } from './ResearchRebuttalReviseButton'
import { ResearchRebuttalAnswerStatus } from './ResearchRebuttalAnswerStatus'
import { RebuttalTranslationBlock } from './ResearchRebuttalTranslation'
import { ResearchRebuttalVersionsDialog } from './ResearchRebuttalVersionsDialog'
import { answerMenuEntries } from './research-rebuttal-answer-menu'
import type { RebuttalActions } from './use-research-rebuttal-actions'
import { TAG_CHIP, RAISED_CARD } from './research-surface-classes'

export function ReplyAuthorBadge({
  author,
  empty
}: {
  author: RebuttalReplyAuthor | null
  empty: boolean
}): React.JSX.Element | null {
  if (empty || !author) {
    return null
  }
  const icon = author === 'human' ? <PenLine aria-hidden /> : <Bot aria-hidden />
  const label =
    author === 'human'
      ? translate('research.rebuttal.author.human', 'Written by you')
      : author === 'agent'
        ? translate('research.rebuttal.author.agent', 'Agent draft')
        : translate('research.rebuttal.author.both', 'You and the agent')
  return (
    <span className="inline-flex items-center gap-1 text-2xs font-medium text-muted-foreground [&>svg]:size-3">
      {icon}
      {label}
    </span>
  )
}

type Props = {
  snapshot: RebuttalSnapshot
  reviewerId: string
  answer: RebuttalAnswer
  readOnly: boolean
  /** Concern above the reply instead of side by side. */
  stacked: boolean
  /** The reviewer who holds this shared answer in full, when it is not this reviewer. */
  homeReviewer: { id: string; name: string; answer: string } | null
  actions: RebuttalActions
  /** Open next-concern predictions this reply triggered, and whether any is stale. */
  predicted: { count: number; stale: boolean } | null
  onShowPredictions: () => void
  /** What this reviewer's whole reply has used of its limit; null for a follow-up round. */
  budget: ({ chars: number } & RebuttalCharLimit) | null
}

/** One concern and its reply: the working unit of the rebuttal. */
export function ResearchRebuttalAnswerRow({
  snapshot,
  reviewerId,
  answer,
  readOnly,
  stacked,
  homeReviewer,
  actions,
  predicted,
  onShowPredictions,
  budget
}: Props): React.JSX.Element {
  const { bundle } = snapshot
  const { cluster, points, label: answerLabel } = answer
  const slot = cluster?.id ?? null
  const reply = cluster?.response ?? ''
  const busy = useRebuttalSlotBusy(slot)
  const [selection, setSelection] = useState<string | null>(null)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [editingBase, setEditingBase] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const proposal = slot ? (snapshot.proposals.find((entry) => entry.slot === slot) ?? null) : null
  const paperChanges: RebuttalPaperChange[] = slot
    ? snapshot.paperChanges.filter((change) => change.cluster === slot)
    : []
  const first = points[0]
  const title = cluster?.title || first?.summary || first?.quote || ''
  const links = cluster ? actions.linksFor(cluster) : null

  async function run(task: () => Promise<string | null>): Promise<void> {
    setError(await task())
  }

  const budgetNote = budget ? charLimitNote(budget.chars, budget) : null
  const overBy = budget ? charsOverLimit(budget.chars, budget) : 0

  // Why one list: the ⋯ menu and right-click on the row always offer the same things.
  const entries = answerMenuEntries({
    reply,
    slot,
    action: cluster?.action ?? null,
    readOnly,
    onAsk: (request) => void run(() => actions.askAgent(request)),
    onVersions: () => setVersionsOpen(true)
  })

  async function markReady(): Promise<void> {
    if (!cluster || cluster.status === 'done') {
      return
    }
    const failure = await actions.changeCluster(cluster.id, { status: 'done' })
    setError(failure)
    if (!failure && overBy > 0) {
      toast.warning(
        translate(
          'research.rebuttal.answer.readyOverLimit',
          'Marked Ready, but the reply to {{id}} is {{chars}} characters over its limit',
          { id: reviewerId, chars: overBy.toLocaleString() }
        )
      )
    }
  }

  return (
    <RebuttalContextMenu entries={entries}>
      <article
        aria-label={`${answerLabel}: ${title}`}
        data-answer={answerLabel}
        data-answer-points={points.map((point) => point.id).join(' ')}
        className={RAISED_CARD}
      >
        <div
          className={cn(
            'grid',
            stacked ? 'grid-cols-1' : 'grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'
          )}
        >
          <ResearchRebuttalConcernColumn
            answer={answer}
            reviewerId={reviewerId}
            stacked={stacked}
            readOnly={readOnly}
            links={links}
            bundle={bundle}
            actions={actions}
            onError={setError}
          />
          <div className="min-w-0 space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <ReplyAuthorBadge author={cluster?.author ?? null} empty={!reply.trim()} />
              {predicted ? (
                <button
                  type="button"
                  className={cn(
                    TAG_CHIP,
                    'px-2 text-2xs transition-colors hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-ring',
                    predicted.stale && 'text-status-warning'
                  )}
                  title={translate(
                    'research.rebuttal.answer.predictedTitle',
                    'Next concerns the simulated reviewer predicted from this reply'
                  )}
                  onClick={onShowPredictions}
                >
                  {predicted.stale
                    ? translate(
                        'research.rebuttal.answer.predictedStale',
                        '{{count}} predicted next · reply changed',
                        { count: predicted.count }
                      )
                    : translate('research.rebuttal.answer.predicted', '{{count}} predicted next', {
                        count: predicted.count
                      })}
                </button>
              ) : null}
              {busy ? (
                <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                  <span className="text-shimmer">
                    {translate('research.rebuttal.answer.working', 'Agent is working on this')}
                  </span>
                </span>
              ) : null}
              <div className="ml-auto flex items-center gap-1">
                {cluster ? (
                  <ResearchRebuttalAnswerStatus
                    status={cluster.status}
                    answerLabel={answerLabel}
                    readOnly={readOnly}
                    replyEmpty={!reply.trim()}
                    onChange={(status) => {
                      if (status === 'done') {
                        void markReady()
                      } else {
                        void run(() => actions.changeCluster(cluster.id, { status }))
                      }
                    }}
                  />
                ) : null}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={translate(
                        'research.rebuttal.answer.moreFor',
                        'More for {{label}}',
                        {
                          label: answerLabel
                        }
                      )}
                    >
                      <MoreHorizontal aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <RebuttalDropdownEntries entries={entries} />
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
            <ResearchRebuttalDraftField
              hideLabel
              label={translate('research.rebuttal.answer.replyTo', 'Reply to {{label}}', {
                label: answerLabel
              })}
              value={reply}
              readOnly={readOnly}
              rows={3}
              autoGrow
              placeholder={
                slot
                  ? translate(
                      'research.rebuttal.answer.placeholder',
                      'Write the reply here, or draft it with the agent. Answer first, then evidence.'
                    )
                  : translate(
                      'research.rebuttal.answer.placeholderNoSlot',
                      'Start typing to answer this concern.'
                    )
              }
              onSelectionChange={setSelection}
              onSubmitShortcut={(text) => {
                if (cluster && text.trim() && !readOnly) {
                  void markReady()
                }
              }}
              slot={slot}
              onEditingChange={(editing) => setEditingBase(editing?.base ?? null)}
              onSave={(text, base) => actions.saveReply(slot, first?.id ?? null, text, base)}
              footerExtra={
                <>
                  {budgetNote ? (
                    <span
                      className={cn(
                        'tabular-nums',
                        overBy > 0
                          ? 'text-destructive'
                          : budget?.perComment
                            ? 'text-muted-foreground'
                            : 'text-status-warning'
                      )}
                    >
                      {translate(
                        'research.rebuttal.meter.reviewerNote',
                        'Reply to {{id}}: {{note}}',
                        {
                          id: reviewerId,
                          note: budgetNote
                        }
                      )}
                    </span>
                  ) : null}
                  {readOnly ? null : (
                    <span className="flex items-center gap-0.5">
                      {reply.trim() && slot ? (
                        <ResearchRebuttalReviseButton
                          passage={selection}
                          disabled={!slot}
                          onRevise={(passage, instruction) =>
                            actions.askAgent({ kind: 'revise', slot, passage, instruction })
                          }
                        />
                      ) : null}
                      {!reply.trim() && slot ? (
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void run(() =>
                              actions.askAgent({
                                kind: 'draft',
                                scope: { kind: 'cluster', clusterId: slot }
                              })
                            )
                          }
                        >
                          <Bot aria-hidden />{' '}
                          {translate('research.rebuttal.answer.draftWithAgent', 'Draft with agent')}
                        </Button>
                      ) : null}
                    </span>
                  )}
                </>
              }
            />
            <RebuttalTranslationBlock tkey={slot ? `reply:${slot}` : null} source={reply} />
            {homeReviewer ? (
              <p className="text-2xs leading-4 text-muted-foreground">
                {translate(
                  'research.rebuttal.answer.sharedHome',
                  'The full answer goes to {{name}} ({{answer}}); this reply says “Please see our response to {{name}}.” Change this in Finish.',
                  { name: homeReviewer.name, answer: homeReviewer.answer }
                )}
              </p>
            ) : null}
            {proposal && slot ? (
              <ResearchRebuttalProposalSlot
                proposal={proposal}
                current={reply}
                editingBase={editingBase}
                readOnly={readOnly}
                actions={actions}
              />
            ) : null}
            {paperChanges.map((change) => (
              <ResearchRebuttalPaperChangeCard
                key={change.id}
                change={change}
                readOnly={readOnly}
                onApprove={() => actions.approvePaperChange(change.id)}
                onReject={() => actions.rejectPaperChange(change.id)}
                onOpen={links?.onOpenWriting ?? null}
              />
            ))}
            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        </div>
        {slot ? (
          <ResearchRebuttalVersionsDialog
            snapshot={snapshot}
            slot={slot}
            label={answerLabel}
            current={reply}
            open={versionsOpen}
            onOpenChange={setVersionsOpen}
          />
        ) : null}
      </article>
    </RebuttalContextMenu>
  )
}
