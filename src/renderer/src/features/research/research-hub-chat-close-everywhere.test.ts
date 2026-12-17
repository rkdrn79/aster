// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'

// Close from the sidebar: the chat closes on its host, waits under Closed, and Undo puts it back
// as it was: a tab again only if it was one.

type ToastOptions = { action: { onClick: () => void } }
const mocks = vi.hoisted(() => ({
  toast: Object.assign(vi.fn<(message: string, options: ToastOptions) => void>(), {
    error: vi.fn(),
    dismiss: vi.fn()
  }),
  closeChat: vi.fn(async () => true),
  shown: vi.fn()
}))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/store', () => ({
  // The host still lists the chat, so Undo takes the quick path.
  useAppStore: {
    getState: () => ({
      unifiedTabsByWorktree: {
        'wt-1': [
          { contentType: 'agent-session', entityId: 'b' },
          { contentType: 'agent-session', entityId: 'page' }
        ]
      }
    }),
    subscribe: () => () => undefined
  }
}))
vi.mock('./research-window-tab-actions', () => ({ closeResearchChatTab: mocks.closeChat }))
vi.mock('./research-watch-owner-client', () => ({
  researchChatWaitingCount: async () => ({ jobs: 0, runs: 0 })
}))
vi.mock('@/lib/activate-ai-vault-structured-session', () => ({ revealStructuredSession: vi.fn() }))
vi.mock('@/runtime/local-structured-session-tabs-sync/inventory-refresh', () => ({
  refreshLocalStructuredSessionWorktreeTabs: vi.fn()
}))
vi.mock('@/runtime/structured-agent-session-tab-retirement', () => ({
  structuredAgentSessionRetirementSettled: async () => undefined
}))

const { closeResearchChatEverywhere } = await import('./research-hub-chat-close-everywhere')
const { researchHubChatTabList, researchHubClosedChatTabs, useResearchHubChatTabs } =
  await import('./research-hub-chat-tabs')
const { useResearchHubChat } = await import('./research-hub-chat')

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }
const KEY = '["local","wt-1"]'

function chat(entityId: string, label: string): ResearchChatSessionTab {
  return {
    id: `tab-${entityId}`,
    entityId,
    groupId: 'g',
    worktreeId: 'wt-1',
    contentType: 'agent-session',
    agentSessionAgent: 'codex',
    label,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0
  }
}

async function undo(): Promise<void> {
  await vi.waitFor(() => expect(mocks.toast).toHaveBeenCalled())
  const [, options] = mocks.toast.mock.calls.at(-1) ?? []
  options?.action.onClick()
}

beforeEach(() => {
  localStorage.clear()
  mocks.toast.mockClear()
  mocks.closeChat.mockClear()
  useResearchHubChat.setState({ sessions: {} })
  useResearchHubChatTabs.setState({ tabs: { [KEY]: ['a', 'b'] }, closed: {} })
})

describe('Close from the sidebar', () => {
  it("closes a tab's chat on its host and takes it off the strip, with Undo", async () => {
    closeResearchChatEverywhere(SCOPE, chat('b', 'Method draft'))
    expect(mocks.closeChat).toHaveBeenCalledWith(expect.objectContaining({ entityId: 'b' }))
    expect(researchHubChatTabList(SCOPE)).toEqual(['a'])
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([
      expect.objectContaining({ sessionId: 'b', index: 1, name: 'Method draft' })
    ])
    await undo()
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b'])
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([])
  })

  it('lists a chat that was no tab under Closed, and Undo does not make it one', async () => {
    closeResearchChatEverywhere(SCOPE, chat('page', 'Writing chat'))
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([
      expect.objectContaining({ sessionId: 'page', untabbed: true, name: 'Writing chat' })
    ])
    await undo()
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b'])
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([])
  })

  it('shows the chat again on Undo when it was the one on screen', async () => {
    useResearchHubChat.setState({ sessions: { [KEY]: 'b' } })
    closeResearchChatEverywhere(SCOPE, chat('b', 'Method draft'))
    await undo()
    expect(useResearchHubChat.getState().sessions[KEY]).toBe('b')
  })
})
