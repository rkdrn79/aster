// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'

// The Closed rows: a hover × and "Remove from list" on each closed chat, "Clear list" on the
// Closed header. The actions themselves are tested in research-closed-chat-actions.

const actions = vi.hoisted(() => ({ remove: vi.fn(), clear: vi.fn() }))
vi.mock('@/store', () => {
  const state = { activeWorktreeId: 'wt-a' }
  return {
    useAppStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
      getState: () => state
    })
  }
})
vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: () => 'local'
}))
vi.mock('./research-closed-chat-actions', () => ({
  removeResearchClosedChat: actions.remove,
  clearResearchClosedChats: actions.clear
}))

import { ClosedChatTreeRow, ClosedChatsTreeRow } from './ResearchSidebarTreeClosedRows'
import { PROJECTS } from './research-sidebar-tree.fixtures'
import type { ResearchTreeRow } from './research-sidebar-tree'

const SCOPE = { hostId: 'local', workspaceId: 'wt-a' }
const CHAT = { sessionId: 's-1', name: 'Seed sweep', agent: 'codex' }
const PLACE = { position: 1, siblings: 1, level: 3, expandable: false, expanded: false }

afterEach(() => {
  cleanup()
  actions.remove.mockReset()
  actions.clear.mockReset()
})

function renderClosedChat(onActivate = vi.fn()) {
  const row: Extract<ResearchTreeRow, { kind: 'closed-chat' }> = {
    ...PLACE,
    id: 'closed-chat:a:s-1',
    kind: 'closed-chat',
    project: PROJECTS[0],
    chat: CHAT,
    parentId: 'chats-closed:a'
  }
  render(
    <TooltipProvider>
      <div role="tree">
        <ClosedChatTreeRow
          row={row}
          label="Reopen Seed sweep, Codex"
          handlers={{
            place: null,
            tabStop: true,
            onFocusRow: vi.fn(),
            onActivate,
            onToggle: vi.fn()
          }}
        />
      </div>
    </TooltipProvider>
  )
  return { row, onActivate }
}

describe('a closed chat row', () => {
  it('has an × that takes it off the list only, out of the tab order', () => {
    const { onActivate } = renderClosedChat()
    const remove = screen.getByRole('button', { name: 'Remove Seed sweep from Closed' })
    expect(remove.tabIndex).toBe(-1)
    // Shown on hover and keyboard focus of the row, like the tab ×.
    expect(remove.className).toContain('group-hover/tree-row:flex')
    expect(remove.className).toContain('group-focus-within/tree-row:flex')
    fireEvent.click(remove)
    expect(actions.remove).toHaveBeenCalledWith(SCOPE, CHAT)
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('takes it off with Delete on the focused row too', () => {
    renderClosedChat()
    const row = screen.getByRole('treeitem')
    row.focus()
    fireEvent.keyDown(row, { key: 'Delete' })
    expect(actions.remove).toHaveBeenCalledWith(SCOPE, CHAT)
  })

  it('offers Reopen and Remove from list in its menu', () => {
    const { row, onActivate } = renderClosedChat()
    fireEvent.contextMenu(screen.getByRole('treeitem'), { button: 2, clientX: 10, clientY: 10 })
    const menu = screen.getByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
    ).toEqual(['Reopen', 'Remove from list'])
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reopen' }))
    expect(onActivate).toHaveBeenCalledWith(row)
    fireEvent.contextMenu(screen.getByRole('treeitem'), { button: 2, clientX: 10, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from list' }))
    expect(actions.remove).toHaveBeenCalledWith(SCOPE, CHAT)
  })
})

describe('the Closed header row', () => {
  it('clears the list from its menu', () => {
    const row: Extract<ResearchTreeRow, { kind: 'chats-closed' }> = {
      ...PLACE,
      level: 2,
      expandable: true,
      id: 'chats-closed:a',
      kind: 'chats-closed',
      project: PROJECTS[0],
      count: 2,
      parentId: 'chats:a'
    }
    render(
      <TooltipProvider>
        <div role="tree">
          <ClosedChatsTreeRow
            row={row}
            label="Closed, 2 chats"
            handlers={{
              place: null,
              tabStop: true,
              onFocusRow: vi.fn(),
              onActivate: vi.fn(),
              onToggle: vi.fn()
            }}
          />
        </div>
      </TooltipProvider>
    )
    fireEvent.contextMenu(screen.getByRole('treeitem'), { button: 2, clientX: 10, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Clear list' }))
    expect(actions.clear).toHaveBeenCalledWith(SCOPE)
  })
})
