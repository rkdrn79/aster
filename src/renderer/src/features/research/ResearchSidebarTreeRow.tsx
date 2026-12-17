import { createContext, forwardRef, useContext } from 'react'
import {
  BookOpen,
  CalendarClock,
  Cpu,
  FilePenLine,
  FlaskConical,
  LayoutGrid,
  MessageSquareReply,
  MessageSquareText,
  Shapes,
  SquareTerminal,
  type LucideIcon
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { buttonVariants } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { ResearchDeadlineNavBadge } from './research-deadline-nav-badge'
import { researchHomeNeedsYou, type ResearchHomeActivity } from './research-home-activity'
import { useRemoteHostLabel } from './research-host-label'
import type {
  ResearchSpace,
  ResearchTreeConversation,
  ResearchTreeRow
} from './research-sidebar-tree'
import type { ResearchTreeRowPlace } from './research-sidebar-tree-current'
import {
  researchClosedChatRowLabel,
  researchExperimentRowLabel,
  researchSpaceLabel,
  researchTerminalPhaseLabel,
  researchTreeCountLabel
} from './research-sidebar-tree-labels'
import { ResearchTreeExtraContent } from './ResearchSidebarTreeExtraContent'
import { ResearchOrderGrip, ResearchTreeOrderContext } from './ResearchSidebarTreeOrder'
import { Count, FoldButton, OpenMark } from './ResearchSidebarTreeParts'
import { ResearchProjectMonogram } from './ResearchProjectMonogram'
import { researchChatAgentLabel } from './research-chat-agent'
import { researchChatDisplayTitle } from './research-chat-label'

/**
 * Each level steps in by one chevron's width. A project's own rows start one step further in, past
 * the guide line under its chevron; a leaf under a group sits under the group's icon.
 */
export const TREE_INDENT_PX = 16
const GROUP_GUIDE_GAP_PX = 8
const LEAF_EXTRA_INDENT_PX = 8

/** False in a side, whose rows are its one project's and sit at the top level with no guide. */
export const ResearchTreeGuideContext = createContext(true)

export function researchTreeIndentPx(row: ResearchTreeRow, guided = true): number {
  const leafUnderGroup =
    row.kind === 'conversation' ||
    row.kind === 'closed-chat' ||
    row.kind === 'experiment' ||
    row.kind === 'experiment-filter' ||
    row.kind === 'experiment-chat' ||
    row.kind === 'terminal-agent' ||
    row.kind === 'terminal-task' ||
    row.kind === 'terminal-empty' ||
    row.kind === 'more'
  const guideGap = guided && row.level > 1 ? GROUP_GUIDE_GAP_PX : 0
  return (row.level - 1) * TREE_INDENT_PX + guideGap + (leafUnderGroup ? LEAF_EXTRA_INDENT_PX : 0)
}

/** Where a project's guide line runs: under the centre of its row's chevron. */
export const TREE_GUIDE_LEFT_PX = 15

export { researchSpaceLabel }

export const RESEARCH_SPACE_ICONS: Record<ResearchSpace, LucideIcon> = {
  writing: FilePenLine,
  figures: Shapes,
  rebuttal: MessageSquareReply,
  library: BookOpen,
  terminal: SquareTerminal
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

/** A chat's title and, where known, its agent: the mark a sighted person reads it by. */
function researchChatRowLabel(tab: ResearchTreeConversation['tab']): string {
  const title = researchChatDisplayTitle(tab)
  const agent = researchChatAgentLabel(tab)
  return agent ? `${title}, ${agent}` : title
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
    case 'conversation':
      return researchChatRowLabel(row.conversation.tab)
    case 'chats-closed':
    case 'closed-chat':
      return researchClosedChatRowLabel(row)
    case 'experiments':
      return translate('research.navigation.experiments', 'Experiments')
    case 'experiment':
      return researchExperimentRowLabel(row.experiment)
    case 'experiment-filter':
      return translate('research.tree.findExperiments', 'Find experiments')
    case 'experiment-chat':
      return researchChatRowLabel(row.conversation.tab)
    case 'terminal-worktree':
      return `${row.group.name}, ${translate('research.tree.agentCount', '{{count}} agents', {
        count: row.count,
        defaultValue_one: '{{count}} agent'
      })}`
    case 'terminal-agent':
      return row.agent.label
    case 'terminal-task':
      return `${row.task.task}, ${researchTerminalPhaseLabel(row.task.phase)}`
    case 'terminal-empty':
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
  place: ResearchTreeRowPlace
  tabStop: boolean
  onFocusRow: (id: string) => void
  onActivate: (row: ResearchTreeRow) => void
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'onClick' | 'onFocus'>

/** A row's ARIA tree item. Only it takes the keyboard; the buttons inside it stay mouse-only. */
export const ResearchTreeItemShell = forwardRef<HTMLDivElement, ShellProps>(
  function ResearchTreeItemShell(
    { row, label, place, tabStop, onFocusRow, onActivate, children, className, style, ...rest },
    ref
  ) {
    const guided = useContext(ResearchTreeGuideContext)
    const dragged = useContext(ResearchTreeOrderContext)?.draggingIds.has(row.id) === true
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
        aria-current={place === 'current' ? 'true' : undefined}
        aria-description={
          place === 'open'
            ? translate('research.tree.openBeside', 'Open beside the chat')
            : undefined
        }
        aria-label={label}
        tabIndex={tabStop ? 0 : -1}
        data-tree-dragging={dragged ? '' : undefined}
        className={cn(
          'group/tree-row relative rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
          dragged && 'opacity-50',
          className
        )}
        style={{ ...style, marginLeft: researchTreeIndentPx(row, guided) }}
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
        <ResearchOrderGrip row={row} />
        {children}
      </div>
    )
  }
)

/**
 * The visible row: a ghost button's look, raised while it is where the person is. A row whose
 * panel is shown beside the chat stays flat and carries the open mark instead, so the one place
 * the person is never competes with what happens to be open.
 */
export function TreeRowFace({
  place = null,
  header = false,
  className,
  children
}: {
  place?: ResearchTreeRowPlace
  /** A project's own row: a little taller and larger, the head of its group. */
  header?: boolean
  className?: string
  children: React.ReactNode
}): React.JSX.Element {
  const current = place === 'current'
  return (
    <div
      data-tree-place={place ?? undefined}
      className={cn(
        buttonVariants({ variant: current ? 'secondary' : 'ghost', size: 'sm' }),
        'w-full min-w-0 justify-start gap-2 px-2',
        header ? 'h-9 text-sm font-medium' : 'text-[13px] font-normal',
        // Why the raised shadow here too: the chat rows are real buttons and get it from the
        // sidebar's tokens, and every current row should look the same.
        current && 'shadow-raised',
        className
      )}
    >
      {children}
      {place === 'open' ? <OpenMark /> : null}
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
        'size-1.5 shrink-0 rounded-full',
        state.tone === 'attention' ? 'bg-status-warning' : 'bg-status-success'
      )}
    />
  )
}

function ProjectHostLabel({ hostId }: { hostId: string | undefined }): React.JSX.Element | null {
  const label = useRemoteHostLabel(hostId)
  return label ? (
    // Why it gives way first: the project's own name is what tells projects apart.
    <span className="min-w-6 shrink-[4] truncate text-2xs font-normal text-muted-foreground">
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
          <span className="min-w-0 flex-1 truncate">
            {translate('research.home.overview', 'Home')}
          </span>
        </>
      )
    case 'planning':
      return (
        <>
          <CalendarClock aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            {translate('research.navigation.deadlines', 'Deadlines')}
          </span>
          <ResearchDeadlineNavBadge />
        </>
      )
    case 'compute':
      return (
        <>
          <Cpu aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            {translate('research.navigation.compute', 'Compute')}
          </span>
        </>
      )
    case 'project':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <ResearchProjectMonogram name={row.project.name} color={row.project.badgeColor} />
          <span className="min-w-0 truncate" title={row.project.name}>
            {row.project.name}
          </span>
          <ProjectHostLabel hostId={row.project.workspaces[0]?.executionHostId} />
          <span className="ml-auto flex shrink-0 items-center">
            <StateDot activity={activity} />
          </span>
        </>
      )
    case 'chats':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <MessageSquareText aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            {translate('research.tree.chats', 'Chats')}
          </span>
          {/* Why only folded: open, the chats below are the count. */}
          {row.expanded ? null : (
            <Count value={row.count} label={researchTreeCountLabel('chats', row.count)} />
          )}
        </>
      )
    case 'experiments':
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <FlaskConical aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            {translate('research.navigation.experiments', 'Experiments')}
          </span>
          {row.expanded ? null : (
            <Count value={row.count} label={researchTreeCountLabel('experiments', row.count)} />
          )}
        </>
      )
    case 'experiment':
    case 'chats-closed':
    case 'closed-chat':
    case 'terminal-worktree':
    case 'terminal-agent':
    case 'terminal-task':
    case 'terminal-empty':
      return <ResearchTreeExtraContent row={row} onToggle={onToggle} />
    case 'space': {
      const Icon = RESEARCH_SPACE_ICONS[row.space]
      return (
        <>
          <FoldButton row={row} onToggle={onToggle} />
          <Icon aria-hidden />
          <span className="min-w-0 flex-1 truncate">{researchSpaceLabel(row.space)}</span>
        </>
      )
    }
    case 'more':
      return (
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {row.showingAll
            ? translate('research.tree.showFewer', 'Show fewer')
            : translate('research.tree.showMore', 'Show {{count}} more', { count: row.hidden })}
        </span>
      )
  }
}
