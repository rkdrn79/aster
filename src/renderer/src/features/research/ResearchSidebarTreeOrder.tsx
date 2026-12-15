import { createContext, useContext } from 'react'
import { ArrowDown, ArrowUp, ArrowUpToLine, EyeOff, RotateCcw } from 'lucide-react'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { getShortcutPlatform } from '@/lib/shortcut-platform'
import { isResearchSpace, type ResearchOrderMove } from './research-sidebar-order'
import { useResearchOrderAnnouncement } from './research-sidebar-order-actions'
import type { ResearchOrderPlace } from './research-sidebar-order-groups'
import type { ResearchTreeRow } from './research-sidebar-tree-types'

/** What the tree's rows and menus use to move rows, kept in one place by `useResearchTreeOrder`. */
export type ResearchTreeOrderApi = {
  /** Where a row sits among the rows it can swap with; null for a row that cannot move. */
  place: (rowId: string) => ResearchOrderPlace | null
  move: (row: ResearchTreeRow, move: ResearchOrderMove) => boolean
  /** Leaves a space out of the sidebar. */
  hide: (row: ResearchTreeRow) => void
  reset: () => void
  /** The arrangement is the one a person starts with, so there is nothing to reset. */
  isDefault: boolean
  /** A press on a grip; it becomes a drag once the pointer has travelled a few pixels. */
  gripDown: (event: React.PointerEvent<HTMLElement>, row: ResearchTreeRow) => void
  /** The row whose grip is held, while it is dragged. */
  draggingId: string | null
  /** That row and what is open under it, which show dimmed. */
  draggingIds: ReadonlySet<string>
}

export const ResearchTreeOrderContext = createContext<ResearchTreeOrderApi | null>(null)

/** The chord that moves a focused row, written for the platform. */
function moveChord(arrow: '↑' | '↓'): string {
  return getShortcutPlatform() === 'darwin' ? `⌥${arrow}` : `Alt+${arrow}`
}

/**
 * The little handle at a row's left edge: it shows while the row is hovered and starts a drag
 * with the mouse. The keyboard has Alt+Up and Alt+Down, a screen reader the row's menu, so it
 * stays out of the tab order and the accessibility tree.
 */
export function ResearchOrderGrip({ row }: { row: ResearchTreeRow }): React.JSX.Element | null {
  const order = useContext(ResearchTreeOrderContext)
  if (!order?.place(row.id)) {
    return null
  }
  return (
    <span
      aria-hidden
      data-tree-grip=""
      className={cn(
        'absolute inset-y-0 -left-2.5 z-10 flex w-2.5 cursor-grab touch-none items-center justify-center text-muted-foreground opacity-0 transition-opacity duration-(--duration-fast) ease-out-quint hover:text-foreground group-hover/tree-row:opacity-100 motion-reduce:transition-none',
        order.draggingId === row.id && 'cursor-grabbing opacity-100'
      )}
      onPointerDown={(event) => order.gripDown(event, row)}
      onClick={(event) => event.stopPropagation()}
    >
      <svg viewBox="0 0 6 10" className="h-2.5 w-1.5" fill="currentColor">
        <circle cx="1.25" cy="1.5" r="1" />
        <circle cx="4.75" cy="1.5" r="1" />
        <circle cx="1.25" cy="5" r="1" />
        <circle cx="4.75" cy="5" r="1" />
        <circle cx="1.25" cy="8.5" r="1" />
        <circle cx="4.75" cy="8.5" r="1" />
      </svg>
    </span>
  )
}

/**
 * Move up, Move down, Move to top, and for a space Hide in all projects, then Reset order: the same
 * actions as dragging and as Alt+Up and Alt+Down. Renders nothing for a row that cannot move.
 */
export function ResearchOrderMenuItems({
  row,
  separator,
  onPick
}: {
  row: ResearchTreeRow
  /** Where to draw the rule that sets these items apart from the menu's own. */
  separator: 'before' | 'after' | null
  /** Called when any of these is chosen, so the menu can hand the keyboard back to the row. */
  onPick?: () => void
}): React.JSX.Element | null {
  const order = useContext(ResearchTreeOrderContext)
  const place = order?.place(row.id)
  if (!order || !place) {
    return null
  }
  const { subject } = place.unit
  const pick = (action: () => unknown): void => {
    onPick?.()
    action()
  }
  const first = place.index === 0
  const last = place.index === place.count - 1
  return (
    <>
      {separator === 'before' ? <DropdownMenuSeparator /> : null}
      <DropdownMenuItem disabled={first} onSelect={() => pick(() => order.move(row, 'up'))}>
        <ArrowUp aria-hidden />
        {translate('research.order.moveUp', 'Move up')}
        <DropdownMenuShortcut>{moveChord('↑')}</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem disabled={last} onSelect={() => pick(() => order.move(row, 'down'))}>
        <ArrowDown aria-hidden />
        {translate('research.order.moveDown', 'Move down')}
        <DropdownMenuShortcut>{moveChord('↓')}</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem disabled={first} onSelect={() => pick(() => order.move(row, 'top'))}>
        <ArrowUpToLine aria-hidden />
        {translate('research.order.moveToTop', 'Move to top')}
      </DropdownMenuItem>
      {subject.kind === 'item' && isResearchSpace(subject.item) ? (
        <DropdownMenuItem onSelect={() => pick(() => order.hide(row))}>
          <EyeOff aria-hidden />
          {translate('research.order.hide', 'Hide in all projects')}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuItem disabled={order.isDefault} onSelect={() => pick(order.reset)}>
        <RotateCcw aria-hidden />
        {translate('research.order.reset', 'Reset order')}
      </DropdownMenuItem>
      {separator === 'after' ? <DropdownMenuSeparator /> : null}
    </>
  )
}

/** Says out loud where a row went, or why it stayed: the sidebar's live region. */
export function ResearchOrderLiveRegion(): React.JSX.Element {
  const message = useResearchOrderAnnouncement((state) => state.message)
  return (
    <div role="status" aria-live="polite" aria-atomic data-tree-order-status="" className="sr-only">
      {message}
    </div>
  )
}

/** The thin line that shows where a dragged row would land. */
export function ResearchOrderDropLine({
  line
}: {
  line: { top: number; left: number; width: number } | null
}): React.JSX.Element | null {
  return line ? (
    <div
      aria-hidden
      data-tree-drop-line=""
      className="pointer-events-none absolute z-20 h-0.5 rounded-full bg-primary"
      style={{ top: line.top, left: line.left, width: line.width }}
    />
  ) : null
}
