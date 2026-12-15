import { useRef, useState } from 'react'
import { Ellipsis } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import type { ResearchHomeProject } from './research-home-projects'
import {
  ResearchProjectMenuItems,
  useResearchFolderProjectRemoval,
  useResearchProjectRename
} from './research-home-project-actions'
import { ResearchOrderMenuItems } from './ResearchSidebarTreeOrder'
import type { ResearchTreeRow } from './research-sidebar-tree'
import { ResearchSlackProjectDialog } from './ResearchSlackProjectDialog'
import { ResearchWandbProjectDialog } from './ResearchWandbProjectDialog'
import { isContextMenuKey } from './ResearchTreeRowMenu'
import { translate } from '@/i18n/i18n'

/**
 * The Home card's project actions on a sidebar row: right-click it, use its hover "⋯", or press
 * the Menu key or Shift+F10 on the focused row. The "⋯" stays out of the tab order, since the
 * tree keeps one tab stop. `orderRow` (the row's Move up, Move down…) leads the menu on a row that
 * can be moved.
 */
export function ResearchProjectRowMenu({
  project,
  showTrigger,
  orderRow,
  className,
  children
}: {
  project: ResearchHomeProject
  /** Rows that already carry a "⋯" keep right-click only. */
  showTrigger: boolean
  /** The tree row these actions belong to: its Move up, Move down… lead the menu. */
  orderRow?: ResearchTreeRow
  className?: string
  children: React.ReactNode
}): React.JSX.Element {
  const rename = useResearchProjectRename(project)
  const removeFolderProject = useResearchFolderProjectRemoval(project)
  const [slackOpen, setSlackOpen] = useState(false)
  const [wandbOpen, setWandbOpen] = useState(false)
  const [contextPoint, setContextPoint] = useState<{ x: number; y: number } | null>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  // Why: a move re-inserts the row, which drops the keyboard's place; once the menu closes the
  // row gets it back. Every other choice leaves the menu's own focus handling alone.
  const restoreRow = useRef(false)
  const onCloseAutoFocus = (event: Event): void => {
    if (restoreRow.current) {
      event.preventDefault()
      wrapperRef.current
        ?.querySelector<HTMLElement>('[role=treeitem]')
        ?.focus({ preventScroll: true })
    }
    restoreRow.current = false
  }
  const items = (
    <>
      {orderRow ? (
        <ResearchOrderMenuItems
          row={orderRow}
          separator="after"
          onPick={() => {
            restoreRow.current = true
          }}
        />
      ) : null}
      <ResearchProjectMenuItems
        project={project}
        onRename={rename.open}
        onSlack={() => setSlackOpen(true)}
        onWandb={() => setWandbOpen(true)}
        onRemoveFolderProject={removeFolderProject.open}
      />
    </>
  )
  return (
    <div
      ref={wrapperRef}
      className={cn('group relative flex min-w-0 items-center', className)}
      onKeyDown={(event) => {
        const row = wrapperRef.current?.querySelector<HTMLElement>('[role=treeitem]')
        if (!isContextMenuKey(event) || !row || event.target !== row) {
          return
        }
        event.preventDefault()
        const bounds = event.currentTarget.getBoundingClientRect()
        const target = row.getBoundingClientRect()
        // Why: a menu opened from the keyboard gives the keyboard back to its row.
        restoreRow.current = true
        setContextPoint({ x: target.left - bounds.left + 24, y: target.bottom - bounds.top })
      }}
      onContextMenu={(event) => {
        // Why: React bubbles events out of portals; the open menu or rename dialog keeps its own.
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) {
          return
        }
        event.preventDefault()
        const bounds = event.currentTarget.getBoundingClientRect()
        setContextPoint({ x: event.clientX - bounds.left, y: event.clientY - bounds.top })
      }}
    >
      {children}
      {showTrigger ? (
        <span className="flex w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:opacity-100 focus-within:w-auto focus-within:opacity-100 has-[[data-state=open]]:w-auto has-[[data-state=open]]:opacity-100">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                tabIndex={-1}
                aria-label={translate('research.tree.actionsFor', 'Actions for {{name}}', {
                  name: project.name
                })}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" onCloseAutoFocus={onCloseAutoFocus}>
              {items}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      ) : null}
      <DropdownMenu
        modal={false}
        open={contextPoint !== null}
        onOpenChange={(open) => {
          if (!open) {
            setContextPoint(null)
          }
        }}
      >
        <DropdownMenuTrigger asChild>
          <span
            aria-hidden
            className="pointer-events-none absolute size-px opacity-0"
            style={contextPoint ? { left: contextPoint.x, top: contextPoint.y } : undefined}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" onCloseAutoFocus={onCloseAutoFocus}>
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
      {rename.dialog}
      {removeFolderProject.dialog}
      <ResearchSlackProjectDialog project={project} open={slackOpen} onOpenChange={setSlackOpen} />
      <ResearchWandbProjectDialog project={project} open={wandbOpen} onOpenChange={setWandbOpen} />
    </div>
  )
}
