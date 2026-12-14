import { useRef, useState } from 'react'
import { Ellipsis } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

type MenuPoint = { x: number; y: number }

export type ResearchTreeRowMenuProps = {
  /** Names the "⋯" button, e.g. "Actions for baseline". */
  triggerLabel: string
  /**
   * The menu's items. `keepFocus` is called by an item that moves the keyboard somewhere itself
   * (Rename puts it in a field), so closing the menu does not take it back to the row.
   */
  renderItems: (keepFocus: () => void) => React.ReactNode
  /** False keeps the menu to right-click and the menu key, for a row with its own button. */
  showTrigger?: boolean
  className?: string
  children: React.ReactNode
}

/** A key that asks for the context menu: the Menu key, or Shift+F10 (macOS has neither natively). */
export function isContextMenuKey(event: Pick<KeyboardEvent, 'key' | 'shiftKey'>): boolean {
  return event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)
}

/**
 * Row actions for a tree row: the same items on right-click, from a hover "⋯" button, and from
 * the keyboard (Menu key or Shift+F10 on the focused row). The "⋯" button stays out of the tab
 * order, since the tree keeps one tab stop; the keyboard has the row's own menu.
 */
export function ResearchTreeRowMenu({
  triggerLabel,
  renderItems,
  showTrigger = true,
  className,
  children
}: ResearchTreeRowMenuProps): React.JSX.Element {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(true)
  const [point, setPoint] = useState<MenuPoint | null>(null)
  const [triggerOpen, setTriggerOpen] = useState(false)

  function keepFocus(): void {
    restoreFocus.current = false
  }
  function row(): HTMLElement | null {
    return wrapperRef.current?.querySelector<HTMLElement>('[role=treeitem]') ?? null
  }
  function openAtRow(): void {
    const bounds = wrapperRef.current?.getBoundingClientRect()
    const target = row()?.getBoundingClientRect()
    if (!bounds || !target) {
      return
    }
    restoreFocus.current = true
    setPoint({ x: target.left - bounds.left + 24, y: target.bottom - bounds.top })
  }
  function onCloseAutoFocus(event: Event): void {
    event.preventDefault()
    if (restoreFocus.current) {
      row()?.focus({ preventScroll: true })
    }
    restoreFocus.current = true
  }

  return (
    <div
      ref={wrapperRef}
      className={cn('group relative flex min-w-0 items-center', className)}
      onContextMenu={(event) => {
        // Why: React bubbles events out of portals; the open menu keeps its own.
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) {
          return
        }
        event.preventDefault()
        // Why: a menu key (Windows, Linux) arrives as a context menu event with no pointer button.
        if (event.button !== 2 && event.clientX === 0 && event.clientY === 0) {
          openAtRow()
          return
        }
        const bounds = event.currentTarget.getBoundingClientRect()
        restoreFocus.current = true
        setPoint({ x: event.clientX - bounds.left, y: event.clientY - bounds.top })
      }}
      onKeyDown={(event) => {
        if (
          !isContextMenuKey(event) ||
          !(event.target instanceof Element) ||
          event.target !== row() ||
          !event.currentTarget.contains(event.target)
        ) {
          return
        }
        event.preventDefault()
        openAtRow()
      }}
    >
      {children}
      {showTrigger ? (
        <span
          className={cn(
            'flex w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:opacity-100 focus-within:w-auto focus-within:opacity-100',
            triggerOpen && 'w-auto opacity-100'
          )}
        >
          <DropdownMenu modal={false} open={triggerOpen} onOpenChange={setTriggerOpen}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-xs" tabIndex={-1} aria-label={triggerLabel}>
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" onCloseAutoFocus={onCloseAutoFocus}>
              {renderItems(keepFocus)}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      ) : null}
      <DropdownMenu
        modal={false}
        open={point !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPoint(null)
          }
        }}
      >
        <DropdownMenuTrigger asChild>
          <span
            aria-hidden
            className="pointer-events-none absolute size-px opacity-0"
            style={point ? { left: point.x, top: point.y } : undefined}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" onCloseAutoFocus={onCloseAutoFocus}>
          {renderItems(keepFocus)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
