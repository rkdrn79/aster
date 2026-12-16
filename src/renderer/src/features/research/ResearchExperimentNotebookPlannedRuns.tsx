import { useMemo, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { cn } from '@/lib/utils'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import { openResearchChatTab } from './research-agent-review-launch'
import {
  experimentPlanItems,
  planItemStatusLabel,
  type PlanItem,
  type PlanItemStatus
} from './research-experiment-plan'
import type { ExperimentWorkspace } from './research-experiment-workspace-state'
import { summaryBaselineDelta } from './research-experiment-workspace-summary-format'
import { formatDeltaInColumn, formatMetricInColumn } from './research-metric-column-format'
import { researchChatLabel } from './research-handoff-send'
import { catalogRunReference } from './use-research-harness-experiment'
import { copyTextWithToast } from './research-save-to-computer'

const STATUS_DOT: Record<PlanItemStatus['kind'], string> = {
  proposed: 'border border-muted-foreground',
  approved: 'bg-foreground',
  'needs-code': 'bg-status-warning',
  'handed-off': 'bg-foreground',
  launched: 'bg-muted-foreground/50',
  rejected: 'bg-muted-foreground/30'
}

function LaunchedResult({
  workspace,
  reference
}: {
  workspace: ExperimentWorkspace
  reference: string
}): React.JSX.Element {
  const run = workspace.runs.find((entry) => catalogRunReference(entry) === reference)
  const summary = workspace.summaries.byRun.get(reference) ?? null
  const value = summary?.primary?.last ?? null
  const delta = summaryBaselineDelta(summary, workspace.baseline?.reference ?? null, 'last')
  const decimals = workspace.metricDecimals
  const result = value
    ? `${formatMetricInColumn(value.value, decimals)}${delta === null ? '' : ` (${formatDeltaInColumn(delta, decimals)})`}`
    : null
  return (
    <>
      {run ? (
        <button
          type="button"
          className="max-w-40 truncate rounded-sm hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => workspace.openRun(run.id)}
        >
          {run.name}
        </button>
      ) : (
        <span className="max-w-40 truncate font-mono">{reference}</span>
      )}
      {result ? <span className="font-mono tabular-nums text-foreground">{result}</span> : null}
    </>
  )
}

function HandedOff({
  workspace,
  sessionId
}: {
  workspace: ExperimentWorkspace
  sessionId: string | null
}): React.JSX.Element {
  const experiment = workspace.experiment
  const tab = useAppStore((state) =>
    sessionId && experiment
      ? (state.unifiedTabsByWorktree[experiment.workspaceId] ?? []).find(
          (entry) => entry.entityId === sessionId
        )
      : undefined
  )
  return (
    <>
      <span className="max-w-48 truncate">
        {translate('research.notebook.plan.handedTo', 'Handed to {{chat}}', {
          chat: researchChatLabel(tab)
        })}
      </span>
      {tab && sessionId && experiment ? (
        <Button
          size="xs"
          variant="ghost"
          onClick={() => openResearchChatTab(experiment.workspaceId, sessionId)}
        >
          {translate('research.notebook.plan.open', 'Open')}
        </Button>
      ) : null}
    </>
  )
}

function PlanRow({
  item,
  workspace
}: {
  item: PlanItem
  workspace: ExperimentWorkspace
}): React.JSX.Element {
  const { proposal, status } = item
  const { decisions } = workspace
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <li
          aria-label={translate('research.notebook.plan.plannedRun', 'Planned run {{title}}', {
            title: proposal.title
          })}
          className="flex min-h-7 min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 py-0.5 text-sm"
        >
          <span
            aria-hidden
            className={cn('size-1.5 shrink-0 rounded-full', STATUS_DOT[status.kind])}
          />
          {/* Why wrap: a narrow window must still show the whole planned Run, not an ellipsis. */}
          <span className="min-w-48 flex-1 break-words" title={proposal.rationale || undefined}>
            {proposal.title}
          </span>
          <span className="ml-auto flex min-w-0 shrink-0 items-center gap-2 text-xs text-muted-foreground">
            {status.kind === 'handed-off' ? (
              <HandedOff workspace={workspace} sessionId={status.sessionId} />
            ) : (
              <span>{planItemStatusLabel(status)}</span>
            )}
            {status.kind === 'launched' && status.run ? (
              <LaunchedResult workspace={workspace} reference={status.run} />
            ) : null}
            {status.kind === 'approved' ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={translate(
                      'research.notebook.plan.rowOptions',
                      '{{title}} options',
                      {
                        title: proposal.title
                      }
                    )}
                    disabled={decisions.busyId !== null}
                  >
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => decisions.resend(proposal)}>
                    {translate(
                      'research.notebook.plan.tellAgentAgain',
                      'Tell the proposing agent again'
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => decisions.sendToExperimentChat(proposal)}>
                    {translate(
                      'research.notebook.plan.sendToChat',
                      'Send to experiment chat to launch'
                    )}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </span>
        </li>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        <ContextMenuItem
          onSelect={() =>
            void copyTextWithToast(
              proposal.command,
              translate('research.proposalRow.whatCommand', 'command')
            )
          }
        >
          {translate('research.proposalRow.copyCommand', 'Copy command')}
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={() =>
            void copyTextWithToast(
              proposal.title,
              translate('research.notebook.plan.whatTitle', 'title')
            )
          }
        >
          {translate('research.notebook.plan.copyTitle', 'Copy title')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function PlannedRuns({
  workspace
}: {
  workspace: ExperimentWorkspace
}): React.JSX.Element | null {
  const [showRejected, setShowRejected] = useState(false)
  const { runs, statusOf, proposals } = workspace
  const plan = useMemo(() => {
    const byReference = new Map<string, ResearchRunRecord>()
    for (const run of runs) {
      const reference = catalogRunReference(run)
      if (reference) {
        byReference.set(reference, run)
      }
    }
    return experimentPlanItems(proposals.proposals, (reference) => {
      const run = byReference.get(reference)
      return run ? statusOf(run).state : null
    })
  }, [proposals.proposals, runs, statusOf])
  if (!plan.items.length && !plan.rejected.length) {
    return null
  }
  const shown = showRejected ? [...plan.items, ...plan.rejected] : plan.items
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-medium text-muted-foreground">
        {translate('research.notebook.plan.plannedRuns', 'Planned runs')}
      </h3>
      <ul aria-label={translate('research.notebook.plan.plannedRuns', 'Planned runs')}>
        {shown.map((item) => (
          <PlanRow key={item.proposal.id} item={item} workspace={workspace} />
        ))}
      </ul>
      {plan.rejected.length ? (
        <Button size="xs" variant="ghost" onClick={() => setShowRejected((value) => !value)}>
          {showRejected
            ? translate('research.notebook.plan.hideRejected', 'Hide rejected')
            : translate('research.notebook.plan.rejectedCount', '{{total}} rejected', {
                total: plan.rejected.length
              })}
        </Button>
      ) : null}
    </div>
  )
}
