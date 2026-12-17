import {
  Archive,
  GitBranch,
  History,
  MessageSquareText,
  Send,
  SquareTerminal,
  X
} from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import { AgentIcon } from '@/lib/agent-catalog'
import { knownResearchAgent } from './research-chat-agent'
import { dismissResearchDelegations } from './research-delegation-dismissals'
import { researchDelegationDismissible } from './research-delegation-lifecycle'
import { Count, FoldButton } from './ResearchSidebarTreeParts'
import type { ResearchTreeExperimentStatus, ResearchTreeRow } from './research-sidebar-tree'
import {
  researchClosedChatName,
  researchExperimentStateLabel,
  researchExperimentStatus,
  researchTerminalPhaseLabel,
  researchTreeCountLabel
} from './research-sidebar-tree-labels'

type ExtraRow = Extract<
  ResearchTreeRow,
  {
    kind:
      | 'experiment'
      | 'chats-closed'
      | 'closed-chat'
      | 'terminal-worktree'
      | 'terminal-agent'
      | 'terminal-task'
      | 'terminal-empty'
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

/**
 * An Experiment's mark, where other rows have their icon: a filled dot for a state that wants a
 * look (failed, needs you, running) and a hollow ring when nothing is going on. An archived one
 * shows the archive box. A row with chats under it shows its chevron here on hover and while open.
 */
function ExperimentGlyph({
  row,
  onToggle
}: {
  row: Extract<ExtraRow, { kind: 'experiment' }>
  onToggle: (row: ResearchTreeRow) => void
}): React.JSX.Element {
  const { experiment } = row
  const status = researchExperimentStatus(experiment)
  const label = experiment.archived
    ? translate('research.tree.archived', 'Archived')
    : (researchExperimentStateLabel(status) ??
      translate('research.tree.state.idle', 'Nothing running'))
  const mark = experiment.archived ? (
    <Archive aria-hidden className="size-3.5 text-muted-foreground" />
  ) : status.state ? (
    <span aria-hidden className={cn('size-1.5 rounded-full', STATE_DOT[status.state])} />
  ) : (
    <span aria-hidden className="size-1.5 rounded-full border border-muted-foreground/60" />
  )
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="relative flex size-4 shrink-0 items-center justify-center"
    >
      <span
        className={cn(
          'flex items-center justify-center transition-opacity duration-(--duration-fast) ease-out-quint',
          row.expandable && 'group-hover/tree-row:opacity-0',
          row.expanded && 'opacity-0'
        )}
      >
        {mark}
      </span>
      {row.expandable ? (
        <FoldButton
          row={row}
          onToggle={onToggle}
          className={cn(
            'absolute inset-0 transition-opacity duration-(--duration-fast) ease-out-quint',
            row.expanded ? 'opacity-100' : 'opacity-0 group-hover/tree-row:opacity-100'
          )}
        />
      ) : null}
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
    return <Dot className="bg-status-success" label={researchTerminalPhaseLabel('running')} />
  }
  if (state === 'waiting' || state === 'blocked') {
    return <Dot className="bg-status-warning" label={researchTerminalPhaseLabel('attention')} />
  }
  return null
}

const TASK_DOT: Record<
  Extract<ExtraRow, { kind: 'terminal-task' }>['task']['phase'],
  string | null
> = {
  running: 'bg-status-success',
  attention: 'bg-status-warning',
  failed: 'bg-destructive',
  done: null
}

/** What a row shows inside its face for Experiments, Closed chats and the Terminal list. */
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
          <ExperimentGlyph row={row} onToggle={onToggle} />
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              row.experiment.archived && 'text-muted-foreground'
            )}
            title={row.experiment.name}
          >
            {row.experiment.name}
          </span>
          {/* Why one meaning: the number is always Runs; the mark says what needs a look. */}
          <Count
            value={row.experiment.runs}
            label={researchTreeCountLabel('runs', row.experiment.runs)}
          />
        </>
      )
    case 'chats-closed':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <History aria-hidden />
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            {translate('research.tree.closedChats', 'Closed')}
          </span>
          {row.expanded ? null : (
            <Count value={row.count} label={researchTreeCountLabel('chats', row.count)} />
          )}
        </>
      )
    case 'closed-chat': {
      const agent = knownResearchAgent(row.chat.agent)
      const name = researchClosedChatName(row.chat.name)
      return (
        <>
          {agent ? (
            <span
              aria-hidden
              className="flex size-4 shrink-0 items-center justify-center opacity-70"
            >
              <AgentIcon agent={agent} size={14} />
            </span>
          ) : (
            <MessageSquareText aria-hidden />
          )}
          <span className="min-w-0 flex-1 truncate text-muted-foreground" title={name}>
            {name}
          </span>
        </>
      )
    }
    case 'terminal-worktree':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <GitBranch aria-hidden />
          <span
            className="min-w-0 flex-1 truncate"
            title={[row.group.name, row.group.branch].filter(Boolean).join(' · ')}
          >
            {row.group.name}
          </span>
          <Count
            value={row.count}
            label={translate('research.tree.agentCount', '{{count}} agents', {
              count: row.count,
              defaultValue_one: '{{count}} agent'
            })}
          />
        </>
      )
    case 'terminal-agent':
      return (
        <>
          <SquareTerminal aria-hidden />
          <span className="min-w-0 flex-1 truncate" title={row.agent.label}>
            {row.agent.label}
          </span>
          <AgentStateDot tabId={row.agent.id} />
        </>
      )
    case 'terminal-task': {
      const dot = TASK_DOT[row.task.phase]
      return (
        <>
          <Send aria-hidden />
          <span className="min-w-0 flex-1 truncate" title={`${row.task.task} · ${row.task.detail}`}>
            {row.task.task}
          </span>
          {dot ? (
            <Dot className={dot} label={researchTerminalPhaseLabel(row.task.phase)} />
          ) : (
            <span className="shrink-0 text-2xs text-muted-foreground">
              {researchTerminalPhaseLabel(row.task.phase)}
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
    case 'terminal-empty':
      return (
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {translate('research.tree.noAgents', 'No agents running')}
        </span>
      )
  }
}
