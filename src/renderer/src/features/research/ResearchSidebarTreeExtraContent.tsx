import { Archive, GitBranch, Send, SquareTerminal, X } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import { dismissResearchDelegations } from './research-delegation-dismissals'
import { researchDelegationDismissible } from './research-delegation-lifecycle'
import { Count, FoldButton } from './ResearchSidebarTreeParts'
import type { ResearchTreeExperimentStatus, ResearchTreeRow } from './research-sidebar-tree'
import {
  researchExperimentStateLabel,
  researchExperimentStatus,
  researchWorkbenchPhaseLabel
} from './research-sidebar-tree-labels'

type ExtraRow = Extract<
  ResearchTreeRow,
  {
    kind:
      | 'experiment'
      | 'workbench-worktree'
      | 'workbench-agent'
      | 'workbench-task'
      | 'workbench-empty'
  }
>

const STATE_DOT: Record<NonNullable<ResearchTreeExperimentStatus['state']>, string> = {
  failed: 'bg-destructive',
  'needs-you': 'bg-status-warning',
  running: 'bg-status-success'
}

function Dot({ className, label }: { className: string; label: string | null }): React.JSX.Element {
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label ?? undefined}
      aria-hidden={label ? undefined : true}
      title={label ?? undefined}
      className={cn('size-1.5 shrink-0 rounded-full', className)}
    />
  )
}

/** An Experiment's dot and number: the needs-you count when there is one, else its Runs. */
function ExperimentTail({
  experiment
}: {
  experiment: Extract<ExtraRow, { kind: 'experiment' }>['experiment']
}): React.JSX.Element {
  const status = researchExperimentStatus(experiment)
  const state = researchExperimentStateLabel(status)
  const needsYou = status.needsYou > 0
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1.5">
      {experiment.archived ? (
        <Archive
          role="img"
          aria-label={translate('research.tree.archived', 'Archived')}
          className="size-3.5 text-muted-foreground"
        />
      ) : null}
      {status.state ? <Dot className={STATE_DOT[status.state]} label={state} /> : null}
      <span
        aria-label={
          needsYou
            ? translate('research.tree.needsYou', '{{count}} need you', { count: status.needsYou })
            : translate('research.tree.runCount', 'Runs: {{count}}', { count: experiment.runs })
        }
        className="font-mono text-xs text-muted-foreground tabular-nums"
      >
        {needsYou ? status.needsYou : experiment.runs}
      </span>
    </span>
  )
}

/** The agent's own state, read live: working is quiet green, waiting on the person is amber. */
function AgentStateDot({ tabId }: { tabId: string }): React.JSX.Element | null {
  const state = useAppStore(
    useShallow((entry) => {
      const found = Object.values(entry.agentStatusByPaneKey).find(
        (status) => status.tabId === tabId || status.paneKey.startsWith(`${tabId}:`)
      )
      return found?.state ?? null
    })
  )
  if (state === 'working') {
    return (
      <Dot className="ml-auto bg-status-success" label={researchWorkbenchPhaseLabel('running')} />
    )
  }
  if (state === 'waiting' || state === 'blocked') {
    return (
      <Dot className="ml-auto bg-status-warning" label={researchWorkbenchPhaseLabel('attention')} />
    )
  }
  return null
}

const TASK_DOT: Record<
  Extract<ExtraRow, { kind: 'workbench-task' }>['task']['phase'],
  string | null
> = {
  running: 'bg-status-success',
  attention: 'bg-status-warning',
  failed: 'bg-destructive',
  done: null
}

/** What a row shows inside its face for the rows N1b added: Experiments and the Workbench list. */
export function ResearchTreeExtraContent({
  row,
  onToggle
}: {
  row: ExtraRow
  onToggle: (row: ResearchTreeRow) => void
}): React.JSX.Element {
  switch (row.kind) {
    case 'experiment':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <span
            className={cn('min-w-0 truncate', row.experiment.archived && 'text-muted-foreground')}
            title={row.experiment.name}
          >
            {row.experiment.name}
          </span>
          <ExperimentTail experiment={row.experiment} />
        </>
      )
    case 'workbench-worktree':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <GitBranch aria-hidden />
          <span
            className="min-w-0 truncate"
            title={[row.group.name, row.group.branch].filter(Boolean).join(' · ')}
          >
            {row.group.name}
          </span>
          <Count
            value={row.count}
            label={translate('research.tree.agentCount', 'Agents: {{count}}', { count: row.count })}
          />
        </>
      )
    case 'workbench-agent':
      return (
        <>
          <SquareTerminal aria-hidden />
          <span className="min-w-0 truncate" title={row.agent.label}>
            {row.agent.label}
          </span>
          <AgentStateDot tabId={row.agent.id} />
        </>
      )
    case 'workbench-task': {
      const dot = TASK_DOT[row.task.phase]
      return (
        <>
          <Send aria-hidden />
          <span className="min-w-0 truncate" title={`${row.task.task} · ${row.task.detail}`}>
            {row.task.task}
          </span>
          {dot ? (
            <Dot
              className={cn(dot, 'ml-auto')}
              label={researchWorkbenchPhaseLabel(row.task.phase)}
            />
          ) : (
            <span className="ml-auto shrink-0 text-2xs text-muted-foreground">
              {researchWorkbenchPhaseLabel(row.task.phase)}
            </span>
          )}
          {researchDelegationDismissible(row.task.phase) ? (
            <Button
              size="icon-xs"
              variant="ghost"
              tabIndex={-1}
              className="-mr-1 size-5"
              aria-label={translate('research.tree.dismissTask', 'Dismiss {{name}}', {
                name: row.task.task
              })}
              onClick={(event) => {
                event.stopPropagation()
                dismissResearchDelegations([row.task.id])
              }}
            >
              <X aria-hidden />
            </Button>
          ) : null}
        </>
      )
    }
    case 'workbench-empty':
      return (
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {translate('research.tree.noAgents', 'No agents running')}
        </span>
      )
  }
}
