// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

// A terminal as a hub tab: + → Terminal opens one beside the shown tab and shows it; its × closes
// it everywhere through the Workbench's running-process guard.

type CloseOptions = { force?: boolean; skipRunningProcessConfirm?: boolean; onClosed?: () => void }
const mocks = vi.hoisted(() => {
  const holder: {
    terminals: { id: string }[]
    environmentId: string | null
    listeners: (() => void)[]
  } = { terminals: [], environmentId: null, listeners: [] }
  return {
    ...holder,
    createShell: vi.fn<(workspaceId: string) => string | null>(),
    createRemote: vi.fn(),
    closeTerminalTab: vi.fn<(tabId: string, options?: CloseOptions) => void>(),
    toastError: vi.fn()
  }
})
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: mocks.toastError }) }))
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({ tabsByWorktree: { 'wt-1': mocks.terminals } }),
    subscribe: (listener: () => void) => {
      mocks.listeners.push(listener)
      return () => undefined
    }
  }
}))
vi.mock('@/components/terminal/terminal-tab-actions', () => ({
  closeTerminalTab: mocks.closeTerminalTab
}))
vi.mock('@/lib/terminal-worktree-route', () => ({
  resolveTerminalWorktreeRoute: () => ({ runtimeEnvironmentId: mocks.environmentId })
}))
vi.mock('@/runtime/web-runtime-terminal-creation', () => ({
  createWebRuntimeSessionTerminal: mocks.createRemote
}))
vi.mock('./research-terminal-launch', () => ({
  createResearchShellTerminal: mocks.createShell,
  // Why the real close's shape: the main window closes its own terminals with closeTerminalTab.
  closeResearchTerminal: (tabId: string, options?: Record<string, unknown>) =>
    mocks.closeTerminalTab(tabId, options)
}))

const { closeResearchHubTerminal, openResearchHubTerminal, withResearchHubTerminalTab } =
  await import('./research-hub-terminal-tabs')
const { useResearchHubShownTerminal } = await import('./research-hub-shown-terminal')
const { researchHubChatTabList, useResearchHubChatTabs } = await import('./research-hub-chat-tabs')

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }
const REMOTE = { hostId: 'runtime:env-1', workspaceId: 'wt-1' }
const KEY = '["local","wt-1"]'
const shownTerminal = (key = KEY) => useResearchHubShownTerminal.getState().byScope[key] ?? null

beforeEach(() => {
  localStorage.clear()
  mocks.terminals = []
  mocks.environmentId = null
  mocks.listeners = []
  mocks.createShell.mockReset()
  mocks.createRemote.mockReset()
  mocks.closeTerminalTab.mockReset()
  mocks.toastError.mockReset()
  useResearchHubShownTerminal.setState({ byScope: {} })
  useResearchHubChatTabs.setState({
    tabs: { [KEY]: ['a', 'b'], '["runtime:env-1","wt-1"]': ['a'] },
    closed: {}
  })
})

describe('opening a terminal as a hub tab', () => {
  it('puts its tab right after the shown one, or at the end', () => {
    expect(withResearchHubTerminalTab(['a', 'b'], 't1', 'a')).toEqual(['a', 'terminal:t1', 'b'])
    expect(withResearchHubTerminalTab(['a', 'b'], 't1', null)).toEqual(['a', 'b', 'terminal:t1'])
    expect(withResearchHubTerminalTab(['a', 'terminal:t1'], 't1', 'a')).toEqual([
      'a',
      'terminal:t1'
    ])
  })

  it('opens a shell of the project beside the shown chat and shows it', async () => {
    mocks.createShell.mockReturnValue('t1')
    expect(await openResearchHubTerminal(SCOPE, 'a')).toBe('t1')
    expect(mocks.createShell).toHaveBeenCalledWith('wt-1')
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'terminal:t1', 'b'])
    expect(shownTerminal()).toBe('t1')
  })

  it('on a paired server, waits for the server to list the new terminal', async () => {
    mocks.environmentId = 'env-1'
    mocks.terminals = [{ id: 'old' }]
    mocks.createRemote.mockImplementation(async () => {
      setTimeout(() => {
        mocks.terminals = [{ id: 'old' }, { id: 'remote-new' }]
        for (const listener of mocks.listeners) {
          listener()
        }
      }, 0)
      return { status: 'created' }
    })
    expect(await openResearchHubTerminal(REMOTE, 'a')).toBe('remote-new')
    expect(mocks.createRemote).toHaveBeenCalledWith(
      expect.objectContaining({ worktreeId: 'wt-1', environmentId: 'env-1', activate: false })
    )
    expect(mocks.createShell).not.toHaveBeenCalled()
    expect(researchHubChatTabList(REMOTE)).toEqual(['a', 'terminal:remote-new'])
  })

  it('says so when the terminal did not open', async () => {
    mocks.environmentId = 'env-1'
    mocks.createRemote.mockResolvedValue({ status: 'failed', message: 'offline' })
    expect(await openResearchHubTerminal(REMOTE, 'a')).toBeNull()
    expect(mocks.toastError).toHaveBeenCalledWith('The terminal did not open.')
    expect(researchHubChatTabList(REMOTE)).toEqual(['a'])
  })
})

describe('closing a terminal tab', () => {
  beforeEach(() => {
    useResearchHubChatTabs.setState({ tabs: { [KEY]: ['a', 'terminal:t1', 'b'] }, closed: {} })
  })

  it('asks the Workbench to close it, guard included, and drops its tab once it is gone', () => {
    const onClosed = vi.fn()
    closeResearchHubTerminal(SCOPE, 't1', onClosed)
    const [tabId, options] = mocks.closeTerminalTab.mock.calls[0]
    expect(tabId).toBe('t1')
    // Why: no force and no skip, so a running process asks the person first.
    expect(options?.force).toBeUndefined()
    expect(options?.skipRunningProcessConfirm).toBeUndefined()
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'terminal:t1', 'b'])
    options?.onClosed?.()
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b'])
    expect(onClosed).toHaveBeenCalledTimes(1)
  })

  it('keeps the tab when the person keeps a running process', () => {
    const onClosed = vi.fn()
    // The guard's confirm was cancelled: onClosed never comes.
    mocks.closeTerminalTab.mockImplementation(() => undefined)
    closeResearchHubTerminal(SCOPE, 't1', onClosed)
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'terminal:t1', 'b'])
    expect(onClosed).not.toHaveBeenCalled()
  })
})
