import { useState } from 'react'
import { Bot, FilePenLine, History, Loader2, MoreHorizontal, PenLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { AnimatedCheck } from '@/components/ui/animated-check'
import { ToggleGroup } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { translate } from '@/i18n/i18n'
import type {
  RebuttalClusterStatus,
  RebuttalReplyAuthor
} from '../../../../research-harness/research-rebuttal-model.mjs'
import type { RebuttalPaperChange } from '../../../../research-harness/research-rebuttal-records.mjs'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import { useRebuttalSlotBusy } from './research-rebuttal-turns'
import type { RebuttalAnswer } from './research-rebuttal-view'
import { ResearchRebuttalConcernColumn } from './ResearchRebuttalConcernColumn'
import { ResearchRebuttalDraftField } from './ResearchRebuttalDraftField'
import { ResearchRebuttalPaperChangeCard } from './ResearchRebuttalPaperChangeCard'
import { ResearchRebuttalProposalSlot } from './ResearchRebuttalProposalSlot'
import { ResearchRebuttalReviseButton } from './ResearchRebuttalReviseButton'
import { ResearchRebuttalStatusChoice } from './ResearchRebuttalStatusChoice'
import { RebuttalTranslationBlock } from './ResearchRebuttalTranslation'
import { ResearchRebuttalVersionsDialog } from './ResearchRebuttalVersionsDialog'
import type { RebuttalActions } from './use-research-rebuttal-actions'
import { TAG_CHIP, RAISED_CARD } from './research-surface-classes'

function statusLabel(status: RebuttalClusterStatus): string {
  switch (status) {
    case 'todo':
      return translate('research.rebuttal.status.todo', 'To do')
    case 'drafting':
      return translate('research.rebuttal.status.drafting', 'Drafting')
    case 'done':
      return translate('research.rebuttal.status.done', 'Ready')
  }
}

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
  onShowPredictions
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

  return (
    <article
      aria-label={`${answerLabel}: ${title}`}
      data-answer={answerLabel}
      data-answer-points={points.map((point) => point.id).join(' ')}
      className={RAISED_CARD}
    >
      <div
        className={cn('grid', stacked ? 'grid-cols-1' : 'grid-cols-[minmax(0,5fr)_minmax(0,7fr)]')}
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
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="xs"
                  value={cluster.status}
                  disabled={readOnly}
                  aria-label={translate(
                    'research.rebuttal.answer.statusOf',
                    'Status of {{label}}',
                    {
                      label: answerLabel
                    }
                  )}
                  onValueChange={(value) => {
                    if (value === 'done' && !reply.trim()) {
                      return
                    }
                    if (value === 'todo' || value === 'drafting' || value === 'done') {
                      void run(() => actions.changeCluster(cluster.id, { status: value }))
                    }
                  }}
                >
                  {(['todo', 'drafting', 'done'] as const).map((status) => (
                    <ResearchRebuttalStatusChoice
                      key={status}
                      status={status}
                      needsReply={status === 'done' && !readOnly && !reply.trim()}
                    >
                      {status === 'done' ? (
                        // Why the hidden twin: Ready keeps the check's width, so marking it
                        // never shifts the control under the pointer.
                        <span className="inline-grid place-items-center">
                          <span
                            aria-hidden
                            className="invisible col-start-1 row-start-1 inline-flex items-center gap-1"
                          >
                            <span className="size-3" />
                            {statusLabel(status)}
                          </span>
                          <span className="col-start-1 row-start-1 inline-flex items-center gap-1">
                            {/* Mounted only when Ready: the check draws itself as the reply is marked. */}
                            {cluster.status === 'done' ? (
                              <span className="inline-flex text-status-success">
                                <AnimatedCheck className="size-4" />
                              </span>
                            ) : null}
                            {statusLabel(status)}
                          </span>
                        </span>
                      ) : (
                        statusLabel(status)
                      )}
                    </ResearchRebuttalStatusChoice>
                  ))}
                </ToggleGroup>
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
                  {slot && !readOnly ? (
                    <DropdownMenuItem
                      onSelect={() =>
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
                    </DropdownMenuItem>
                  ) : null}
                  {slot ? (
                    <DropdownMenuItem onSelect={() => setVersionsOpen(true)}>
                      <History aria-hidden />{' '}
                      {translate('research.rebuttal.answer.versions', 'Versions…')}
                    </DropdownMenuItem>
                  ) : null}
                  {slot && cluster?.action !== 'text' && !readOnly ? (
                    <DropdownMenuItem
                      onSelect={() =>
                        void run(() => actions.askAgent({ kind: 'paper-change', clusterId: slot }))
                      }
                    >
                      <FilePenLine aria-hidden />{' '}
                      {translate(
                        'research.rebuttal.answer.proposePaperChange',
                        'Propose a paper change'
                      )}
                    </DropdownMenuItem>
                  ) : null}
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
            slot={slot}
            onEditingChange={(editing) => setEditingBase(editing?.base ?? null)}
            onSave={(text, base) => actions.saveReply(slot, first?.id ?? null, text, base)}
            footerExtra={
              readOnly ? null : (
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
              )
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
  )
}
