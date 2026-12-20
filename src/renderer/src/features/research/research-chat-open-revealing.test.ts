// Opening a chat a branch line names (its parent, a branch) when it has no tab here: since 1.4.2 a
// closed chat, or one a page or a worker started, has none. Its host publishes it again first; a
// hub chat closed here goes back through the reopen path; a failure says why, never "closed".

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'

const state = vi.hoisted(
  (): { tabs: Partial<Tab>[]; closed: { sessionId: string; index: number }[] } => ({
    tabs: [],
    closed: []
  })
)
const mocks = vi.hoisted(() => ({
  reveal: vi.fn(),
  whenTab: vi.fn(),
  refreshLocal: vi.fn(async () => {}),
  reopen: vi.fn(),
  forget: vi.fn(),
  toastError: vi.fn()
}))

vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }))
vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ unifiedTabsByWorktree: { 'ws-1': state.tabs } }) }
}))
vi.mock('@/lib/activate-ai-vault-structured-session', () => ({
  revealStructuredSession: mocks.reveal
}))
vi.mock('@/runtime/local-structured-session-tabs-sync/inventory-refresh', () => ({
  refreshLocalStructuredSessionWorktreeTabs: mocks.refreshLocal
}))
vi.mock('@/runtime/structured-agent-session-tab-retirement', () => ({
  structuredAgentSessionRetirementSettled: async () => {}
}))
vi.mock('./research-chat-label', () => ({ whenResearchSessionTab: mocks.whenTab }))
vi.mock('./research-hub-chat-reopen', () => ({ reopenResearchHubClosedChat: mocks.reopen }))
vi.mock('./research-hub-chat-tabs', () => ({
  researchHubClosedChatTabs: () => state.closed,
  forgetResearchHubClosedChat: mocks.forget
}))

const { openResearchChatRevealing, researchChatOpenFailureText } =
  await import('./research-chat-open-revealing')

const SERVER = { hostId: 'runtime:gpu', workspaceId: 'ws-1' }
const LOCAL = { hostId: 'local', workspaceId: 'ws-1' }
const chatTab = (sessionId: string): Partial<Tab> => ({
  id: `tab-${sessionId}`,
  contentType: 'agent-session',
  entityId: sessionId
})

beforeEach(() => {
  vi.clearAllMocks()
  state.tabs = []
  state.closed = []
  mocks.reveal.mockResolvedValue('revealed')
  mocks.whenTab.mockImplementation(async (_ws: string, id: string) => chatTab(id))
})

describe('openResearchChatRevealing', () => {
  it('shows a chat that has its tab at once, asking its host nothing', async () => {
    state.tabs = [chatTab('parent')]
    const show = vi.fn()
    expect(await openResearchChatRevealing(SERVER, 'parent', show)).toBe(true)
    expect(show).toHaveBeenCalledWith('parent')
    expect(mocks.reveal).not.toHaveBeenCalled()
  })

  it('reopens a hub chat closed here the way Closed does, so it gets its place back', async () => {
    state.closed = [{ sessionId: 'parent', index: 2 }]
    mocks.reopen.mockResolvedValue(true)
    const show = vi.fn()
    expect(await openResearchChatRevealing(SERVER, 'parent', show)).toBe(true)
    expect(mocks.reopen).toHaveBeenCalledWith(
      SERVER,
      { sessionId: 'parent', index: 2 },
      show,
      expect.any(Function)
    )
    expect(mocks.reveal).not.toHaveBeenCalled()
  })

  it('has the host publish a chat never shown here (a page or worker chat), then shows it', async () => {
    const show = vi.fn()
    expect(await openResearchChatRevealing(SERVER, 'branch-1', show)).toBe(true)
    expect(mocks.reveal).toHaveBeenCalledWith({ worktreeId: 'ws-1', sessionId: 'branch-1' })
    expect(mocks.whenTab).toHaveBeenCalledWith('ws-1', 'branch-1')
    expect(show).toHaveBeenCalledWith('branch-1')
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('refreshes a local inventory after the reveal, as a local host publishes no event', async () => {
    await openResearchChatRevealing(LOCAL, 'branch-1', vi.fn())
    expect(mocks.refreshLocal).toHaveBeenCalledWith('ws-1')
  })

  it('says the chat was deleted when its host has no record of it, and forgets it', async () => {
    mocks.reveal.mockResolvedValue('gone')
    const show = vi.fn()
    expect(await openResearchChatRevealing(SERVER, 'branch-1', show)).toBe(false)
    expect(mocks.toastError).toHaveBeenCalledWith('This chat was deleted.')
    expect(mocks.forget).toHaveBeenCalledWith(SERVER, 'branch-1')
    expect(show).not.toHaveBeenCalled()
  })

  it('says the server is not connected when it did not answer', async () => {
    mocks.reveal.mockResolvedValue('unreachable')
    expect(await openResearchChatRevealing(SERVER, 'branch-1', vi.fn())).toBe(false)
    expect(mocks.toastError).toHaveBeenCalledWith(
      "The server isn't connected, so this chat can't open now."
    )
  })

  it('says to try again when the tab does not come back in time', async () => {
    mocks.whenTab.mockResolvedValue(undefined)
    const show = vi.fn()
    expect(await openResearchChatRevealing(SERVER, 'branch-1', show)).toBe(false)
    expect(mocks.toastError).toHaveBeenCalledWith('The chat did not open. Try again in a moment.')
    expect(show).not.toHaveBeenCalled()
  })

  it('never says a chat is closed', () => {
    for (const failure of ['gone', 'host-cannot-open', 'unreachable', 'missing'] as const) {
      for (const remote of [true, false]) {
        expect(researchChatOpenFailureText(failure, remote)).not.toMatch(/closed/i)
      }
    }
    expect(researchChatOpenFailureText('unreachable', false)).toBe(
      'The chat did not open. Try again in a moment.'
    )
  })
})
