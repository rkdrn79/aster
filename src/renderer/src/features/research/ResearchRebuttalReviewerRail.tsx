import { CheckCircle2, Loader2, Send, Sigma } from 'lucide-react'
import { useSegmentIndicator } from '@/components/ui/segment-indicator'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { RebuttalReviewer } from '../../../../research-harness/research-rebuttal-model.mjs'
import { RebuttalContextMenu, reviewerCopyEntries } from './ResearchRebuttalMenus'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import { useRebuttalTurns } from './research-rebuttal-turns'
import { reviewerProgress } from './research-rebuttal-view'
import { ResearchProgressBar } from './research-progress-bar'

// Why the selected chip paints its own card: until the rail measures it, there is no slider yet.
const CHIP =
  'relative flex shrink-0 flex-col rounded-xl px-3 py-2 text-left transition-colors duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-ring data-[state=inactive]:hover:bg-foreground/5 data-[state=active]:bg-raised data-[state=active]:shadow-raised group-data-[segment-indicator]/rail:data-[state=active]:bg-transparent group-data-[segment-indicator]/rail:data-[state=active]:shadow-none'

/** A reviewer ID, or 'general' for the general response, or 'finish' for the finish page. */
export type RebuttalView = string

function ReviewerChip({
  snapshot,
  reviewer,
  selected,
  onSelect,
  compact
}: {
  snapshot: RebuttalSnapshot
  reviewer: RebuttalReviewer
  selected: boolean
  onSelect: () => void
  compact: boolean
}): React.JSX.Element {
  const progress = reviewerProgress(snapshot, reviewer.id)
  const working = useRebuttalTurns((state) => state.working[`reviewer:${reviewer.id}`] ?? false)
  const label = reviewer.label?.replace(/^Reviewer\s+/i, '').trim()
  const done = progress.total > 0 && progress.ready === progress.total
  const entries = reviewerCopyEntries(snapshot, reviewer.id, progress.drafted)
  if (compact) {
    // Why one line: in a hub panel the replies start right under the reviewers.
    return (
      <RebuttalContextMenu entries={entries}>
        <button
          type="button"
          role="tab"
          aria-selected={selected}
          aria-label={translate(
            'research.rebuttal.rail.compactAria',
            '{{name}}: {{ready}} of {{total}} replies ready',
            {
              name: `${reviewer.id}${label ? ` ${label}` : ''}`,
              ready: progress.ready,
              total: progress.total
            }
          )}
          title={
            progress.waiting
              ? translate('research.rebuttal.rail.toReview', '{{count}} to review', {
                  count: progress.waiting
                })
              : undefined
          }
          data-state={selected ? 'active' : 'inactive'}
          className={cn(CHIP, 'h-7 flex-row items-center gap-1.5 rounded-lg py-0 pr-2.5 pl-2.5')}
          onClick={onSelect}
        >
          <span className="text-xs font-medium">{reviewer.id}</span>
          {label ? (
            <span className="max-w-20 truncate text-xs text-muted-foreground">{label}</span>
          ) : null}
          <span
            className={cn(
              'text-2xs tabular-nums',
              progress.over ? 'text-destructive' : 'text-muted-foreground'
            )}
          >
            {progress.ready}/{progress.total}
          </span>
          {working ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : done ? (
            <CheckCircle2 className="size-3.5 text-status-success" aria-hidden />
          ) : null}
        </button>
      </RebuttalContextMenu>
    )
  }
  return (
    <RebuttalContextMenu entries={entries}>
      <button
        type="button"
        role="tab"
        aria-selected={selected}
        data-state={selected ? 'active' : 'inactive'}
        className={cn(CHIP, 'min-w-44 gap-2')}
        onClick={onSelect}
      >
        <span className="flex items-center gap-2 text-xs">
          <span className="font-medium">{reviewer.id}</span>
          {label ? <span className="max-w-24 truncate text-muted-foreground">{label}</span> : null}
          {reviewer.rating ? (
            <span
              className="ml-auto text-2xs leading-4 tabular-nums text-muted-foreground"
              title={translate('research.rebuttal.reviewForm.score', 'Score')}
            >
              {reviewer.rating}
              {reviewer.confidence
                ? ` · ${translate('research.rebuttal.rail.conf', 'conf {{confidence}}', { confidence: reviewer.confidence })}`
                : ''}
            </span>
          ) : null}
        </span>
        <ResearchProgressBar
          role="progressbar"
          aria-label={translate(
            'research.rebuttal.rail.progressAria',
            '{{id}}: {{ready}} of {{total}} replies ready',
            { id: reviewer.id, ready: progress.ready, total: progress.total }
          )}
          aria-valuemin={0}
          aria-valuemax={progress.total || 1}
          aria-valuenow={progress.ready}
          fills={[
            { fraction: progress.total ? progress.drafted / progress.total : 0, tone: 'soft' },
            {
              fraction: progress.total ? progress.ready / progress.total : 0,
              tone: progress.total > 0 && progress.ready === progress.total ? 'success' : 'ink'
            }
          ]}
        />
        <span className="flex items-center gap-2 text-2xs text-muted-foreground tabular-nums">
          <span>
            {translate('research.rebuttal.finish.readyCount', '{{ready}}/{{total}} ready', {
              ready: progress.ready,
              total: progress.total
            })}
          </span>
          {progress.over ? (
            <span className="text-destructive">
              {translate('research.rebuttal.rail.overLimit', 'over limit')}
            </span>
          ) : null}
          {progress.waiting ? (
            <span>
              ·{' '}
              {translate('research.rebuttal.rail.toReview', '{{count}} to review', {
                count: progress.waiting
              })}
            </span>
          ) : null}
          {working ? (
            <span
              className="ml-auto inline-flex items-center"
              title={translate(
                'research.rebuttal.rail.simWorking',
                'Simulated {{reviewer}} is working',
                {
                  reviewer: reviewer.id
                }
              )}
            >
              <Loader2
                className="size-4 animate-spin"
                aria-label={translate(
                  'research.rebuttal.rail.simWorking',
                  'Simulated {{reviewer}} is working',
                  { reviewer: reviewer.id }
                )}
              />
            </span>
          ) : done ? (
            <CheckCircle2
              className="ml-auto size-4 text-status-success"
              aria-label={translate('research.rebuttal.rail.allReady', 'All ready')}
            />
          ) : null}
        </span>
      </button>
    </RebuttalContextMenu>
  )
}

function ViewChip({
  label,
  detail,
  Icon,
  selected,
  onSelect,
  compact
}: {
  label: string
  detail: string
  Icon: typeof Sigma
  selected: boolean
  onSelect: () => void
  compact: boolean
}): React.JSX.Element {
  if (compact) {
    return (
      <button
        type="button"
        role="tab"
        aria-selected={selected}
        title={detail}
        data-state={selected ? 'active' : 'inactive'}
        className={cn(CHIP, 'h-7 flex-row items-center gap-1.5 rounded-lg px-2.5 py-0')}
        onClick={onSelect}
      >
        <Icon className="size-3.5 text-muted-foreground" aria-hidden />
        <span className="text-xs font-medium">{label}</span>
      </button>
    )
  }
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      data-state={selected ? 'active' : 'inactive'}
      className={cn(CHIP, 'min-w-24 justify-center gap-0.5')}
      onClick={onSelect}
    >
      <span className="flex items-center gap-2 text-xs font-medium">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        {label}
      </span>
      <span className="truncate text-2xs text-muted-foreground">{detail}</span>
    </button>
  )
}

/** Reviewers as tabs with where each stands, plus the general response and finishing. */
export function ResearchRebuttalReviewerRail({
  snapshot,
  view,
  onViewChange,
  compact = false
}: {
  snapshot: RebuttalSnapshot
  view: RebuttalView
  onViewChange: (view: RebuttalView) => void
  /** One line per chip (a hub panel), with the counts as text instead of bars. */
  compact?: boolean
}): React.JSX.Element {
  const { meta } = snapshot.bundle
  const totals = meta.reviewers.map((reviewer) => reviewerProgress(snapshot, reviewer.id))
  const ready = totals.reduce((sum, entry) => sum + entry.ready, 0)
  const total = totals.reduce((sum, entry) => sum + entry.total, 0)
  // One raised card slides between reviewers, the general response and Finish.
  const setRail = useSegmentIndicator<HTMLDivElement>('[data-state="active"]', true)
  return (
    <div className={cn('shrink-0', compact ? 'px-3 pt-2 pb-1' : 'px-4 pt-3 pb-2')}>
      <div
        ref={setRail}
        role="tablist"
        aria-label={translate('research.rebuttal.rail.reviewers', 'Reviewers')}
        className={cn(
          'group/rail scrollbar-none relative flex max-w-full w-fit items-stretch gap-0.5 overflow-x-auto bg-muted p-0.5',
          compact ? 'rounded-[10px]' : 'rounded-2xl p-1'
        )}
      >
        <span
          aria-hidden
          data-slot="segment-indicator"
          className={cn('bg-raised shadow-raised', compact ? 'rounded-lg' : 'rounded-xl')}
        />
        {meta.reviewers.map((reviewer) => (
          <ReviewerChip
            key={reviewer.id}
            snapshot={snapshot}
            reviewer={reviewer}
            selected={view === reviewer.id}
            onSelect={() => onViewChange(reviewer.id)}
            compact={compact}
          />
        ))}
        <span
          className={cn('mx-1 w-px shrink-0 bg-foreground/10', compact ? 'my-1.5' : 'my-3')}
          aria-hidden
        />
        <ViewChip
          label={translate('research.rebuttal.rail.general', 'General')}
          detail={translate('research.rebuttal.rail.sharedResponse', 'Shared response')}
          Icon={Sigma}
          selected={view === 'general'}
          onSelect={() => onViewChange('general')}
          compact={compact}
        />
        <ViewChip
          label={translate('research.rebuttal.rail.finish', 'Finish')}
          detail={
            total
              ? translate('research.rebuttal.finish.readyCount', '{{ready}}/{{total}} ready', {
                  ready,
                  total
                })
              : translate('research.rebuttal.rail.limitsExport', 'Limits and export')
          }
          Icon={Send}
          selected={view === 'finish'}
          onSelect={() => onViewChange('finish')}
          compact={compact}
        />
      </div>
    </div>
  )
}
