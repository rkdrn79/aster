import { useState } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { ResearchAgentPickerMenuItems } from './ResearchAgentPicker'
import { ResearchOrderMenuItems } from './ResearchSidebarTreeOrder'
import {
  ResearchTreeItemShell,
  ResearchTreeRowContent,
  TreeRowFace
} from './ResearchSidebarTreeRow'
import { TreeAddButton } from './ResearchSidebarTreeParts'
import { isContextMenuKey } from './ResearchTreeRowMenu'
import type { ResearchTreeRowPlace } from './research-sidebar-tree-current'
import { focusTreeRow } from './research-sidebar-tree-focus'
import type { ResearchTreeRow } from './research-sidebar-tree'
import { researchProjectWorkspace, startResearchHubChat } from './research-sidebar-open'

/**
 * The Chats row: unfolds its chats, and its "+" (or the row's menu key, or a right-click) opens
 * the agent list; the pick starts the chat in that project's hub.
 */
export function ChatsTreeRow({
  row,
  label,
  title,
  place,
  tabStop,
  open,
  onOpenChange,
  onFocusRow,
  onActivate,
  onToggle
}: {
  row: Extract<ResearchTreeRow, { kind: 'chats' }>
  label: string
  title: string | undefined
  place: ResearchTreeRowPlace
  tabStop: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onFocusRow: (id: string) => void
  onActivate: (row: ResearchTreeRow) => void
  onToggle: (row: ResearchTreeRow) => void
}): React.JSX.Element {
  const activeWorkspaceId = useAppStore((state) => state.activeWorktreeId)
  const workspaceId = researchProjectWorkspace(row.project, activeWorkspaceId).id
  // Why: the "+" opens the agent list alone; the row's own menu (right-click, menu key) adds the
  // order actions below it.
  const [fromRow, setFromRow] = useState(false)
  const addLabel = translate('research.tree.newChatIn', 'New chat in {{name}}', {
    name: row.project.name
  })
  return (
    <ResearchTreeItemShell
      row={row}
      label={label}
      title={title}
      place={place}
      tabStop={tabStop}
      onFocusRow={onFocusRow}
      onActivate={onActivate}
      aria-haspopup="menu"
      aria-keyshortcuts="Shift+F10"
      onKeyDown={(event) => {
        if (isContextMenuKey(event) && event.target === event.currentTarget) {
          event.preventDefault()
          setFromRow(true)
          onOpenChange(true)
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        setFromRow(true)
        onOpenChange(true)
      }}
    >
      <TreeRowFace place={place}>
        <ResearchTreeRowContent row={row} activity={undefined} onToggle={onToggle} />
        <DropdownMenu
          modal={false}
          open={open}
          onOpenChange={(next) => {
            if (!next) {
              setFromRow(false)
            }
            onOpenChange(next)
          }}
        >
          <DropdownMenuTrigger asChild>
            <TreeAddButton label={addLabel} shown={row.count === 0} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="min-w-56"
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              focusTreeRow(document.body, row.id)
            }}
          >
            <DropdownMenuLabel>
              {translate('research.hub.startWith', 'Start a chat with')}
            </DropdownMenuLabel>
            <ResearchAgentPickerMenuItems
              workspaceId={workspaceId}
              onPick={(agent) => void startResearchHubChat(row.project, agent)}
            />
            {fromRow ? <ResearchOrderMenuItems row={row} separator="before" /> : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </TreeRowFace>
    </ResearchTreeItemShell>
  )
}
