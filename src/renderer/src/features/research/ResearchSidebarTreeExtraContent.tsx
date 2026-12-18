import { Archive, History, MessageSquareText } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { AgentIcon } from '@/lib/agent-catalog'
import { knownResearchAgent } from './research-chat-agent'
import { Count, FoldButton } from './ResearchSidebarTreeParts'
import type { ResearchTreeExperimentStatus, ResearchTreeRow } from './research-sidebar-tree'
import {
  researchClosedChatName,
  researchExperimentStateLabel,
  researchExperimentStatus,
  researchTreeCountLabel
} from './research-sidebar-tree-labels'

type ExtraRow = Extract<ResearchTreeRow, { kind: 'experiment' | 'chats-closed' | 'closed-chat' }>

const STATE_DOT: Record<NonNullable<ResearchTreeExperimentStatus['state']>, string> = {
  failed: 'bg-destructive',
  'needs-you': 'bg-status-warning',
  running: 'bg-status-success'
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

/** What a row shows inside its face for Experiments and Closed chats. */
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
  }
}
