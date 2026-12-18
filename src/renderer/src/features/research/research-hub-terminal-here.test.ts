// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CmdJQuickActionContext } from '@/components/cmd-j/quick-action-context'

// 1.4.3 left the sidebar's Terminal space. "New terminal" in ⌘K and an `aster://panel/terminal`
// link both open a new terminal tab in the open project's hub, beside the tab on screen.

const mocks = vi.hoisted(() => ({
  createShell: vi.fn<(workspaceId: string) => string | null>(),
  openView: vi.fn(),
  openPanel: vi.fn()
}))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
vi.mock('@/store', () => {
  const state = {
    activeWorktreeId: 'wt-1',
    activeView: 'research-hub',
    settings: { researchUiEnabled: true },
    tabsByWorktree: { 'wt-1': [] }
  }
  return {
    useAppStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
      getState: () => state,
      subscribe: () => () => undefined
    })
  }
})
vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: () => 'local'
}))
vi.mock('@/lib/terminal-worktree-route', () => ({ resolveTerminalWorktreeRoute: () => null }))
vi.mock('@/components/terminal/terminal-tab-actions', () => ({ closeTerminalTab: vi.fn() }))
vi.mock('./research-terminal-launch', () => ({ createResearchShellTerminal: mocks.createShell }))
vi.mock('./research-navigation', () => ({
  openResearchView: mocks.openView,
  selectResearchInsideProject: () => true
}))
vi.mock('./research-panel-dock-store', () => ({ openResearchPanel: mocks.openPanel }))

const { openResearchPanelLink } = await import('./research-panel-link-open')
const { buildResearchAgentQuickActions } =
  await import('@/components/cmd-j/research-agent-quick-actions')
const { researchHubChatTabList, useResearchHubChatTabs } = await import('./research-hub-chat-tabs')
const { useResearchHubChat } = await import('./research-hub-chat')
const { useResearchHubShownTerminal } = await import('./research-hub-shown-terminal')

const KEY = '["local","wt-1"]'
const CONTEXT: CmdJQuickActionContext = {
  activeView: 'research-hub',
  activeWorktreeId: 'wt-1',
  activeWorktree: null,
  isLoading: false,
  sshStatus: null,
  runtimeMode: 'local-desktop',
  activeGroupId: null,
  openNewBrowserTab: async () => undefined,
  openBrowserUrl: async () => undefined,
  openNewMarkdownFile: async () => undefined,
  openNewTerminalTab: async () => undefined,
  openCreateWorkspace: () => undefined,
  deleteActiveWorkspace: () => undefined,
  openAddQuickCommand: () => undefined
}

beforeEach(() => {
  localStorage.clear()
  mocks.createShell.mockReset()
  mocks.createShell.mockReturnValue('term-new')
  mocks.openView.mockReset()
  mocks.openPanel.mockReset()
  useResearchHubChatTabs.setState({ tabs: { [KEY]: ['chat-a', 'chat-b'] }, closed: {} })
  useResearchHubChat.setState({ sessions: { [KEY]: 'chat-a' } })
  useResearchHubShownTerminal.setState({ byScope: {} })
})

describe('⌘K New terminal', () => {
  it('opens a new terminal tab beside the shown chat and brings the hub forward', async () => {
    const action = buildResearchAgentQuickActions().find(
      (entry) => entry.id === 'research:new-terminal'
    )
    expect(action?.title).toBe('New terminal')
    expect(action?.description).toBe('A shell in a new tab')
    await action?.run(CONTEXT)
    await vi.waitFor(() =>
      expect(researchHubChatTabList({ hostId: 'local', workspaceId: 'wt-1' })).toEqual([
        'chat-a',
        'terminal:term-new',
        'chat-b'
      ])
    )
    expect(mocks.createShell).toHaveBeenCalledWith('wt-1')
    expect(mocks.openView).toHaveBeenCalledWith('research-hub')
    expect(useResearchHubShownTerminal.getState().byScope[KEY]).toBe('term-new')
    // Not the dock's Terminal panel any more.
    expect(mocks.openPanel).not.toHaveBeenCalled()
  })
})

describe('aster://panel/terminal links', () => {
  it('open a new terminal tab instead of an error or the old space', async () => {
    openResearchPanelLink({ kind: 'terminal' })
    await vi.waitFor(() =>
      expect(researchHubChatTabList({ hostId: 'local', workspaceId: 'wt-1' })).toContain(
        'terminal:term-new'
      )
    )
    expect(mocks.openPanel).not.toHaveBeenCalled()
  })

  it('still open every other panel in the dock', () => {
    openResearchPanelLink({ kind: 'figures', target: 'teaser' })
    expect(mocks.openPanel).toHaveBeenCalledWith({ kind: 'figures', target: 'teaser' })
    expect(mocks.createShell).not.toHaveBeenCalled()
  })
})
