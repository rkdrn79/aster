import { ListX, RotateCcw, X } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { useAppStore } from '@/store'
import { clearResearchClosedChats, removeResearchClosedChat } from './research-closed-chat-actions'
import type { ResearchHomeProject } from './research-home-projects'
import type { ResearchHubScope } from './research-hub-scope'
import { researchProjectWorkspace } from './research-sidebar-open'
import type { ResearchTreeRow } from './research-sidebar-tree'
import type { ResearchTreeRowPlace } from './research-sidebar-tree-current'
import { researchClosedChatName } from './research-sidebar-tree-labels'
import {
  ResearchTreeItemShell,
  ResearchTreeRowContent,
  TreeRowFace
} from './ResearchSidebarTreeRow'
import { ResearchTreeRowMenu } from './ResearchTreeRowMenu'

type Handlers = {
  place: ResearchTreeRowPlace
  tabStop: boolean
  onFocusRow: (id: string) => void
  onActivate: (row: ResearchTreeRow) => void
  onToggle: (row: ResearchTreeRow) => void
}

/** The hub of the workspace the project shows, whose Closed list the rows read. */
function useProjectHubScope(project: ResearchHomeProject): ResearchHubScope | null {
  const activeWorkspaceId = useAppStore((state) => state.activeWorktreeId)
  const workspaceId = researchProjectWorkspace(project, activeWorkspaceId).id
  const hostId = useAppStore((state) => getResolvedExecutionHostIdForWorktree(state, workspaceId))
  return hostId ? { hostId, workspaceId } : null
}

/** "Closed (n)": unfolds the closed chats; its menu clears the list (nothing is deleted). */
export function ClosedChatsTreeRow({
  row,
  label,
  handlers
}: {
  row: Extract<ResearchTreeRow, { kind: 'chats-closed' }>
  label: string
  handlers: Handlers
}): React.JSX.Element {
  const scope = useProjectHubScope(row.project)
  const { place, tabStop, onFocusRow, onActivate, onToggle } = handlers
  return (
    <ResearchTreeRowMenu
      triggerLabel={translate('research.tree.actionsFor', 'Actions for {{name}}', { name: label })}
      renderItems={() => (
        <DropdownMenuItem
          disabled={!scope}
          onSelect={() => scope && clearResearchClosedChats(scope)}
        >
          <ListX aria-hidden />
          {translate('research.tree.closed.clear', 'Clear list')}
        </DropdownMenuItem>
      )}
    >
      <ResearchTreeItemShell
        row={row}
        label={label}
        place={place}
        tabStop={tabStop}
        onFocusRow={onFocusRow}
        onActivate={onActivate}
        className="min-w-0 flex-1"
        aria-haspopup="menu"
        aria-keyshortcuts="Shift+F10"
      >
        <TreeRowFace place={place}>
          <ResearchTreeRowContent row={row} activity={undefined} onToggle={onToggle} />
        </TreeRowFace>
      </ResearchTreeItemShell>
    </ResearchTreeRowMenu>
  )
}

/**
 * A closed chat: a click opens it again. Its × (on hover and keyboard focus), Delete on the focused
 * row and "Remove from list" take it off the list only; the conversation stays on its host.
 */
export function ClosedChatTreeRow({
  row,
  label,
  handlers
}: {
  row: Extract<ResearchTreeRow, { kind: 'closed-chat' }>
  label: string
  handlers: Handlers
}): React.JSX.Element {
  const scope = useProjectHubScope(row.project)
  const { place, tabStop, onFocusRow, onActivate, onToggle } = handlers
  const name = researchClosedChatName(row.chat.name)
  const remove = (): void => {
    if (scope) {
      removeResearchClosedChat(scope, row.chat)
    }
  }
  const removeLabel = translate('research.tree.closed.removeNamed', 'Remove {{name}} from Closed', {
    name
  })
  return (
    <ResearchTreeRowMenu
      triggerLabel={translate('research.tree.actionsFor', 'Actions for {{name}}', { name })}
      renderItems={() => (
        <>
          <DropdownMenuItem onSelect={() => onActivate(row)}>
            <RotateCcw aria-hidden />
            {translate('research.tree.closed.reopen', 'Reopen')}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!scope} onSelect={remove}>
            <X aria-hidden />
            {translate('research.tree.closed.remove', 'Remove from list')}
          </DropdownMenuItem>
        </>
      )}
    >
      <ResearchTreeItemShell
        row={row}
        label={label}
        place={place}
        tabStop={tabStop}
        onFocusRow={onFocusRow}
        onActivate={onActivate}
        className="min-w-0 flex-1"
        aria-haspopup="menu"
        aria-keyshortcuts="Delete Shift+F10"
        onKeyDown={(event) => {
          if (
            (event.key === 'Delete' || event.key === 'Backspace') &&
            event.target === event.currentTarget
          ) {
            event.preventDefault()
            remove()
          }
        }}
      >
        <TreeRowFace place={place}>
          <ResearchTreeRowContent row={row} activity={undefined} onToggle={onToggle} />
          <button
            type="button"
            // Why out of the tab order: the tree keeps one stop; Delete on the row does the same.
            tabIndex={-1}
            aria-label={removeLabel}
            title={removeLabel}
            data-closed-chat-remove=""
            className="-mr-1 hidden size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors duration-(--duration-fast) ease-out-quint group-focus-within/tree-row:flex group-hover/tree-row:flex hover:bg-foreground/8 hover:text-foreground"
            onClick={(event) => {
              event.stopPropagation()
              remove()
            }}
          >
            <X aria-hidden className="size-3.5" />
          </button>
        </TreeRowFace>
      </ResearchTreeItemShell>
    </ResearchTreeRowMenu>
  )
}
