// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'
import { TooltipProvider } from '@/components/ui/tooltip'

// The sidebar row's menu (right-click and ⋯) has Close beside Delete: what the tab's × does.

const closeEverywhere = vi.hoisted(() => vi.fn())
vi.mock('@/store', () => ({
  useAppStore: Object.assign(() => undefined, { getState: () => ({ unifiedTabsByWorktree: {} }) })
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('@/components/native-chat/native-chat-composer-draft-store', () => ({
  appendToNativeChatComposerDraft: vi.fn(),
  structuredAgentSessionDraftScopeKey: (id: string) => id
}))
vi.mock('./research-conversation-delete', () => ({
  useDeleteResearchConversation: () => vi.fn()
}))
vi.mock('./ResearchAgentChatPane', () => ({ researchChatSessionTabs: () => [] }))
vi.mock('./research-records-store', () => ({ useResearchRecords: { getState: () => ({}) } }))
vi.mock('./research-library-store', () => ({ useResearchLibrary: { getState: () => ({}) } }))
vi.mock('./research-conversation-home', () => ({ researchConversationHome: () => ({}) }))
vi.mock('./ResearchChatBranchMenuItem', () => ({ ResearchChatBranchMenuItem: () => null }))
vi.mock('./ResearchChatStatusBadge', () => ({ ResearchChatForkStatus: () => null }))
vi.mock('./ResearchChatSessionMenuItems', () => ({ ResearchChatExportMenuItems: () => null }))
vi.mock('./research-hub-chat-close-everywhere', () => ({
  closeResearchChatEverywhere: closeEverywhere
}))

import { ResearchConversationRow } from './ResearchConversationRow'

afterEach(() => {
  cleanup()
  closeEverywhere.mockReset()
})

function chat(over: Partial<Tab> = {}): Tab {
  return {
    id: 'tab-1',
    entityId: 'session-1',
    groupId: 'group-1',
    worktreeId: 'wt-a',
    contentType: 'agent-session',
    agentSessionAgent: 'claude',
    label: 'Seed sweep',
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0,
    ...over
  }
}

function openMenu(tab: Tab, hostId: string | null = 'local'): HTMLElement {
  render(
    <TooltipProvider>
      <ResearchConversationRow
        tab={tab}
        hostId={hostId}
        active={false}
        linkedExperiment={null}
        experiments={[]}
        onSelect={vi.fn()}
      />
    </TooltipProvider>
  )
  fireEvent.contextMenu(screen.getByRole('button', { name: 'Seed sweep, Claude' }))
  return screen.getByRole('menu')
}

describe('Close in the sidebar chat row', () => {
  it("sits right before Delete and closes the chat as the tab's × does", () => {
    const menu = openMenu(chat())
    const items = within(menu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent?.trim())
    expect(items.slice(-2)).toEqual(['Close', 'Delete conversation…'])
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Close' }))
    expect(closeEverywhere).toHaveBeenCalledWith(
      { hostId: 'local', workspaceId: 'wt-a' },
      expect.objectContaining({ id: 'tab-1', entityId: 'session-1', agentSessionAgent: 'claude' })
    )
  })

  it("is not offered where the chat's host is unknown", () => {
    const menu = openMenu(chat(), null)
    expect(within(menu).queryByRole('menuitem', { name: 'Close' })).toBeNull()
  })
})
