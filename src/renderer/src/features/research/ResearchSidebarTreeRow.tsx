import { forwardRef } from 'react'
import {
  BookOpen,
  CalendarClock,
  Cpu,
  FilePenLine,
  FlaskConical,
  LayoutGrid,
  MessageSquareReply,
  MessageSquareText,
  PanelsTopLeft,
  Plus,
  Shapes,
  type LucideIcon
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { buttonVariants } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { ResearchComputeProjectDot } from './ResearchComputeProjectDot'
import { ResearchDeadlineNavBadge } from './research-deadline-nav-badge'
import { researchHomeNeedsYou, type ResearchHomeActivity } from './research-home-activity'
import { useRemoteHostLabel } from './research-host-label'
import type { ResearchSpace, ResearchTreeRow } from './research-sidebar-tree'
import {
  researchExperimentRowLabel,
  researchWorkbenchPhaseLabel
} from './research-sidebar-tree-labels'
import { ResearchTreeExtraContent } from './ResearchSidebarTreeExtraContent'
import { Count, FoldButton } from './ResearchSidebarTreeParts'

/** Each level steps in by one chevron's width; a leaf under a group sits under the group's icon. */
export const TREE_INDENT_PX = 16
const LEAF_EXTRA_INDENT_PX = 8

export function researchTreeIndentPx(row: ResearchTreeRow): number {
  const leafUnderGroup =
    row.kind === 'conversation' ||
    row.kind === 'new-chat' ||
    row.kind === 'new-experiment' ||
    row.kind === 'experiment-filter' ||
    row.kind === 'experiment-chat' ||
    row.kind === 'workbench-agent' ||
    row.kind === 'workbench-task' ||
    row.kind === 'workbench-empty' ||
    row.kind === 'more'
  return (row.level - 1) * TREE_INDENT_PX + (leafUnderGroup ? LEAF_EXTRA_INDENT_PX : 0)
}

export const RESEARCH_SPACE_ICONS: Record<ResearchSpace, LucideIcon> = {
  writing: FilePenLine,
  figures: Shapes,
  rebuttal: MessageSquareReply,
  library: BookOpen,
  workbench: PanelsTopLeft
}

export function researchSpaceLabel(space: ResearchSpace): string {
  switch (space) {
    case 'writing':
      return translate('research.navigation.writing', 'Writing')
    case 'figures':
      return translate('research.navigation.figures', 'Figures')
    case 'rebuttal':
      return translate('research.navigation.rebuttal', 'Rebuttal')
    case 'library':
      return translate('research.navigation.library', 'Library')
    case 'workbench':
      return translate('research.navigation.workbench', 'Workbench')
  }
}

/** The state a project's row shows, as the one dot it carries and the words for it. */
export function researchProjectStateDot(
  activity: ResearchHomeActivity | undefined
): { tone: 'attention' | 'running'; label: string } | null {
  if (!activity) {
    return null
  }
  const needsYou = researchHomeNeedsYou(activity)
  if (needsYou > 0) {
    return {
      tone: 'attention',
      label: translate('research.tree.needsYou', '{{count}} need you', { count: needsYou })
    }
  }
  return activity.running > 0
    ? {
        tone: 'running',
        label: translate('research.tree.running', '{{count}} running', { count: activity.running })
      }
    : null
}

/** The words a screen reader says for a row, which a sighted person reads from its parts. */
export function researchTreeRowLabel(
  row: ResearchTreeRow,
  activity: ResearchHomeActivity | undefined
): string {
  switch (row.kind) {
    case 'home':
      return translate('research.home.overview', 'Home')
    case 'planning':
      return translate('research.navigation.deadlines', 'Deadlines')
    case 'compute':
      return translate('research.navigation.compute', 'Compute')
    case 'project': {
      const state = researchProjectStateDot(activity)
      return state ? `${row.project.name}, ${state.label}` : row.project.name
    }
    case 'chats':
      return translate('research.tree.chats', 'Chats')
    case 'new-chat':
      return translate('research.hub.newChat', 'New chat')
    case 'conversation':
      return (
        row.conversation.tab.customLabel ??
        row.conversation.tab.aiVaultTitle?.title ??
        row.conversation.tab.label
      )
    case 'experiments':
      return translate('research.navigation.experiments', 'Experiments')
    case 'new-experiment':
      return translate('research.tree.newExperiment', 'New experiment')
    case 'experiment':
      return researchExperimentRowLabel(row.experiment)
    case 'experiment-filter':
      return translate('research.tree.findExperiments', 'Find experiments')
    case 'experiment-chat':
      return (
        row.conversation.tab.customLabel ??
        row.conversation.tab.aiVaultTitle?.title ??
        row.conversation.tab.label
      )
    case 'workbench-worktree':
      return `${row.group.name}, ${translate('research.tree.agentCount', 'Agents: {{count}}', { count: row.count })}`
    case 'workbench-agent':
      return row.agent.label
    case 'workbench-task':
      return `${row.task.task}, ${researchWorkbenchPhaseLabel(row.task.phase)}`
    case 'workbench-empty':
      return translate('research.tree.noAgents', 'No agents running')
    case 'space':
      return researchSpaceLabel(row.space)
    case 'more':
      return row.showingAll
        ? translate('research.tree.showFewer', 'Show fewer')
        : translate('research.tree.showMore', 'Show {{count}} more', { count: row.hidden })
  }
}

type ShellProps = {
  row: ResearchTreeRow
  label: string
  current: boolean
  tabStop: boolean
  onFocusRow: (id: string) => void
  onActivate: (row: ResearchTreeRow) => void
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'onClick' | 'onFocus'>

/** A row's ARIA tree item. Only it takes the keyboard; the buttons inside it stay mouse-only. */
export const ResearchTreeItemShell = forwardRef<HTMLDivElement, ShellProps>(
  function ResearchTreeItemShell(
    { row, label, current, tabStop, onFocusRow, onActivate, children, className, style, ...rest },
    ref
  ) {
    return (
      <div
        {...rest}
        ref={ref}
        role="treeitem"
        data-tree-id={row.id}
        aria-level={row.level}
        aria-posinset={row.position}
        aria-setsize={row.siblings}
        aria-expanded={row.expandable ? row.expanded : undefined}
        aria-current={current ? 'true' : undefined}
        aria-label={label}
        tabIndex={tabStop ? 0 : -1}
        className={cn(
          'relative rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
          className
        )}
        style={{ ...style, marginLeft: researchTreeIndentPx(row) }}
        onFocus={() => onFocusRow(row.id)}
        onClick={(event) => {
          // Why: a button or field inside the row (fold, "⋯", the chat itself, a rename) has its own.
          if (
            event.target instanceof Element &&
            event.target.closest('button, a, input, [role=menuitem]')
          ) {
            return
          }
          onActivate(row)
        }}
      >
        {children}
      </div>
    )
  }
)

/** The visible row: a ghost button's look, a secondary one while it is where the person is. */
export function TreeRowFace({
  current,
  medium = false,
  className,
  children
}: {
  current: boolean
  medium?: boolean
  className?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      className={cn(
        buttonVariants({ variant: current ? 'secondary' : 'ghost', size: 'sm' }),
        'w-full min-w-0 justify-start gap-2 px-2',
        medium ? 'font-medium' : 'font-normal',
        className
      )}
    >
      {children}
    </div>
  )
}

function StateDot({
  activity
}: {
  activity: ResearchHomeActivity | undefined
}): React.JSX.Element | null {
  const state = researchProjectStateDot(activity)
  if (!state) {
    return null
  }
  return (
    <span
      role="img"
      aria-label={state.label}
      title={state.label}
      className={cn(
        'ml-auto size-1.5 shrink-0 rounded-full',
        state.tone === 'attention' ? 'bg-status-warning' : 'bg-status-success'
      )}
    />
  )
}

function ProjectHostLabel({ hostId }: { hostId: string | undefined }): React.JSX.Element | null {
  const label = useRemoteHostLabel(hostId)
  return label ? (
    <span className="max-w-[40%] shrink-0 truncate text-2xs font-normal text-muted-foreground">
      {label}
    </span>
  ) : null
}

/** What a row shows inside its face, by kind. Conversation rows bring their own face. */
export function ResearchTreeRowContent({
  row,
  activity,
  onToggle
}: {
  row: Exclude<ResearchTreeRow, { kind: 'conversation' | 'experiment-chat' | 'experiment-filter' }>
  activity: ResearchHomeActivity | undefined
  onToggle: (row: ResearchTreeRow) => void
}): React.JSX.Element {
  useTranslation()
  switch (row.kind) {
    case 'home':
      return (
        <>
          <LayoutGrid aria-hidden />
          <span className="min-w-0 truncate">{translate('research.home.overview', 'Home')}</span>
        </>
      )
    case 'planning':
      return (
        <>
          <CalendarClock aria-hidden />
          <span className="min-w-0 truncate">
            {translate('research.navigation.deadlines', 'Deadlines')}
          </span>
          <ResearchDeadlineNavBadge />
        </>
      )
    case 'compute':
      return (
        <>
          <Cpu aria-hidden />
          <span className="min-w-0 truncate">
            {translate('research.navigation.compute', 'Compute')}
          </span>
        </>
      )
    case 'project':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <ResearchComputeProjectDot color={row.project.badgeColor} />
          <span className="min-w-0 truncate" title={row.project.name}>
            {row.project.name}
          </span>
          <ProjectHostLabel hostId={row.project.workspaces[0]?.executionHostId} />
          <StateDot activity={activity} />
        </>
      )
    case 'chats':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <MessageSquareText aria-hidden />
          <span className="min-w-0 truncate">{translate('research.tree.chats', 'Chats')}</span>
          <Count
            value={row.count}
            label={translate('research.tree.chatCount', 'Chats: {{count}}', { count: row.count })}
          />
        </>
      )
    case 'new-chat':
      return (
        <>
          <Plus aria-hidden />
          <span className="min-w-0 truncate">{translate('research.hub.newChat', 'New chat')}</span>
        </>
      )
    case 'experiments':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <FlaskConical aria-hidden />
          <span className="min-w-0 truncate">
            {translate('research.navigation.experiments', 'Experiments')}
          </span>
          <Count
            value={row.count}
            label={translate('research.tree.experimentCount', 'Experiments: {{count}}', {
              count: row.count
            })}
          />
        </>
      )
    case 'new-experiment':
      return (
        <>
          <Plus aria-hidden />
          <span className="min-w-0 truncate">
            {translate('research.tree.newExperiment', 'New experiment')}
          </span>
        </>
      )
    case 'experiment':
    case 'workbench-worktree':
    case 'workbench-agent':
    case 'workbench-task':
    case 'workbench-empty':
      return <ResearchTreeExtraContent row={row} onToggle={onToggle} />
    case 'space': {
      const Icon = RESEARCH_SPACE_ICONS[row.space]
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <Icon aria-hidden />
          <span className="min-w-0 truncate">{researchSpaceLabel(row.space)}</span>
        </>
      )
    }
    case 'more':
      return (
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {row.showingAll
            ? translate('research.tree.showFewer', 'Show fewer')
            : translate('research.tree.showMore', 'Show {{count}} more', { count: row.hidden })}
        </span>
      )
  }
}
