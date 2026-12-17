// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Opening a closed chat again: its host publishes the chat's tab once more and it goes back to the
// place it had, under the name the person gave it.

type HostTab = { contentType: string; entityId: string; id: string; customLabel?: string }
const mocks = vi.hoisted(() => ({
  tabs: Array.of<HostTab>(),
  reveal: vi.fn<(target: { worktreeId: string; sessionId: string }) => Promise<string>>(),
  settled: vi.fn(async () => undefined),
  refresh: vi.fn(async () => null),
  whenTab: vi.fn(),
  restoreName: vi.fn(async () => undefined),
  toastError: vi.fn()
}))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: mocks.toastError }) }))
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({ unifiedTabsByWorktree: { 'wt-1': mocks.tabs } }),
    subscribe: () => () => undefined
  }
}))
vi.mock('@/lib/activate-ai-vault-structured-session', () => ({
  revealStructuredSession: mocks.reveal
}))
vi.mock('@/runtime/local-structured-session-tabs-sync/inventory-refresh', () => ({
  refreshLocalStructuredSessionWorktreeTabs: mocks.refresh
}))
vi.mock('@/runtime/structured-agent-session-tab-retirement', () => ({
  structuredAgentSessionRetirementSettled: mocks.settled
}))
vi.mock('./research-chat-label', () => ({
  restoreResearchChatName: mocks.restoreName,
  whenResearchSessionTab: mocks.whenTab
}))
vi.mock('./research-window-tab-actions', () => ({ closeResearchChatTab: vi.fn() }))

const { reopenResearchHubClosedChat } = await import('./research-hub-chat-reopen')
const { researchHubChatTabList, researchHubClosedChatTabs, useResearchHubChatTabs } =
  await import('./research-hub-chat-tabs')
const { researchHubClosingChats } = await import('./research-hub-chat-close')

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }
const REMOTE = { hostId: 'runtime:env-1', workspaceId: 'wt-1' }
const ENTRY = {
  sessionId: 'b',
  index: 1,
  name: 'Ablation plan',
  renamed: true as const,
  agent: 'claude',
  at: 5
}

beforeEach(() => {
  localStorage.clear()
  mocks.tabs = []
  for (const mock of Object.values(mocks)) {
    if (typeof mock === 'function' && 'mockClear' in mock) {
      mock.mockClear()
    }
  }
  mocks.whenTab.mockImplementation(async () => {
    const tab = { contentType: 'agent-session', entityId: 'b', id: 'tab-b' }
    mocks.tabs.push(tab)
    return tab
  })
  useResearchHubChatTabs.setState({ tabs: { '["local","wt-1"]': ['a', 'c'] }, closed: {} })
  useResearchHubChatTabs.setState({
    closed: { '["local","wt-1"]': [ENTRY], '["runtime:env-1","wt-1"]': [ENTRY] }
  })
})

describe('opening a closed chat again', () => {
  it('asks its host after the close went through, and puts it back where it was', async () => {
    mocks.reveal.mockResolvedValue('revealed')
    const show = vi.fn()
    expect(await reopenResearchHubClosedChat(SCOPE, ENTRY, show)).toBe(true)
    expect(mocks.settled).toHaveBeenCalledWith('b')
    expect(mocks.settled.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.reveal.mock.invocationCallOrder[0]
    )
    expect(mocks.reveal).toHaveBeenCalledWith({ worktreeId: 'wt-1', sessionId: 'b' })
    expect(mocks.refresh).toHaveBeenCalledWith('wt-1')
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b', 'c'])
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([])
    expect(show).toHaveBeenCalledWith('b')
    expect(mocks.restoreName).toHaveBeenCalledWith('wt-1', 'b', 'Ablation plan', {
      renamed: true
    })
    expect(researchHubClosingChats().has('b')).toBe(false)
  })

  it('brings back at once a chat its host still lists', async () => {
    mocks.tabs = [{ contentType: 'agent-session', entityId: 'b', id: 'tab-b' }]
    const show = vi.fn()
    const reopened = reopenResearchHubClosedChat(SCOPE, ENTRY, show)
    // Why at once: no await before the strip changes, so Undo feels instant.
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b', 'c'])
    expect(show).toHaveBeenCalledWith('b')
    expect(await reopened).toBe(true)
    expect(mocks.reveal).not.toHaveBeenCalled()
  })

  it('forgets a chat its host no longer has, and says so', async () => {
    mocks.reveal.mockResolvedValue('gone')
    expect(await reopenResearchHubClosedChat(SCOPE, ENTRY, vi.fn())).toBe(false)
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([])
    expect(mocks.toastError).toHaveBeenCalledWith(
      'This chat is no longer on its host, so it can’t be opened again.'
    )
  })

  it('keeps it under Closed when a server is not connected, and says that quietly', async () => {
    mocks.reveal.mockResolvedValue('unreachable')
    expect(await reopenResearchHubClosedChat(REMOTE, ENTRY, vi.fn())).toBe(false)
    expect(researchHubClosedChatTabs(REMOTE)).toEqual([ENTRY])
    expect(mocks.toastError).toHaveBeenCalledWith('Server not connected')
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('says to update a host too old to open it', async () => {
    mocks.reveal.mockResolvedValue('host-cannot-open')
    await reopenResearchHubClosedChat(SCOPE, ENTRY, vi.fn())
    expect(mocks.toastError).toHaveBeenCalledWith(
      'This chat can’t be opened again until Aster on its host is updated.'
    )
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([ENTRY])
  })
})
