import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A project window shows the main window's terminals; it asks the main window to make, start,
// close and rename them, and the main window does so with its own terminal actions.

const mocks = vi.hoisted(() => {
  const environmentId: { value: string | null } = { value: null }
  return {
    environmentId,
    createTab: vi.fn(),
    setTabCustomTitle: vi.fn(),
    closeTerminalTab: vi.fn(),
    mount: vi.fn(),
    launchAgent: vi.fn(),
    guard: vi.fn(),
    toastError: vi.fn(),
    windowSurface: { value: false }
  }
})

vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }))
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      createTab: mocks.createTab,
      setTabCustomTitle: mocks.setTabCustomTitle,
      tabsByWorktree: { 'wt-1': [{ id: 'term-1', title: 'zsh' }] }
    })
  }
}))
vi.mock('@/components/terminal/terminal-tab-actions', () => ({
  closeTerminalTab: mocks.closeTerminalTab
}))
vi.mock('@/components/terminal/running-terminal-close-guard', () => ({
  guardRunningTerminalClose: mocks.guard
}))
vi.mock('@/components/terminal/background-terminal-worktree-mount', () => ({
  requestBackgroundTerminalWorktreeMount: mocks.mount
}))
vi.mock('@/lib/launch-agent-in-new-tab', () => ({ launchAgentInNewTab: mocks.launchAgent }))
vi.mock('@/lib/launch-agent-tab-order', () => ({ persistAgentLaunchTabOrder: vi.fn() }))
vi.mock('@/lib/terminal-worktree-route', () => ({
  resolveTerminalWorktreeRoute: () => ({ runtimeEnvironmentId: mocks.environmentId.value })
}))
vi.mock('@/lib/browser-uuid', () => ({ createBrowserUuid: () => 'uuid-1' }))
vi.mock('./research-window-surface', () => ({
  isResearchWindowSurface: () => mocks.windowSurface.value
}))
vi.mock('./research-background-agent-launch', () => ({ runResearchBackgroundAgent: vi.fn() }))
vi.mock('./research-writing-open-editor', () => ({ openManuscriptInEditor: vi.fn() }))
vi.mock('./research-window-tab-actions', () => ({
  closeChatTabHere: vi.fn(),
  renameChatTabHere: vi.fn()
}))

const {
  closeResearchTerminal,
  createResearchShellTerminal,
  renameResearchTerminal,
  startResearchTerminalInBackground
} = await import('./research-terminal-launch')
const { runResearchWindowAction } = await import('./research-window-main-actions')

const runAction = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  mocks.windowSurface.value = false
  mocks.environmentId.value = null
  mocks.createTab.mockImplementation(
    (_ws: string, _a: unknown, _b: unknown, options: { id?: string }) => ({
      id: options.id ?? 'term-new'
    })
  )
  runAction.mockResolvedValue({ ok: true })
  vi.stubGlobal('window', { api: { researchWindow: { runAction } } })
})

afterEach(() => vi.unstubAllGlobals())

describe('terminals from a project window', () => {
  beforeEach(() => {
    mocks.windowSurface.value = true
  })

  it('names a new shell here and asks the main window to make it with that id', () => {
    expect(createResearchShellTerminal('wt-1', '/p/runs')).toBe('uuid-1')
    expect(mocks.createTab).not.toHaveBeenCalled()
    expect(runAction).toHaveBeenCalledWith({
      kind: 'create-terminal',
      workspaceId: 'wt-1',
      tabId: 'uuid-1',
      cwd: '/p/runs'
    })
  })

  it("leaves a server's terminal for its server to name", () => {
    mocks.environmentId.value = 'env-1'
    expect(createResearchShellTerminal('wt-1')).toBeNull()
    expect(runAction).toHaveBeenCalledWith({ kind: 'create-terminal', workspaceId: 'wt-1' })
  })

  it('asks the main window to start, rename and close a terminal, asking first here', async () => {
    startResearchTerminalInBackground('wt-1', 'term-1')
    renameResearchTerminal('term-1', 'train')
    const onClosed = vi.fn()
    closeResearchTerminal('term-1', { onClosed })
    expect(mocks.mount).not.toHaveBeenCalled()
    expect(runAction).toHaveBeenCalledWith({
      kind: 'start-terminal',
      workspaceId: 'wt-1',
      tabId: 'term-1'
    })
    expect(runAction).toHaveBeenCalledWith({
      kind: 'rename-terminal',
      tabId: 'term-1',
      title: 'train'
    })
    // The running-process prompt is this window's; the close goes to the main window after it.
    expect(mocks.guard).toHaveBeenCalledWith(
      expect.objectContaining({ terminalTabId: 'term-1', tabLabel: 'zsh' })
    )
    mocks.guard.mock.calls[0][0].onClose()
    await vi.waitFor(() => expect(onClosed).toHaveBeenCalled())
    expect(runAction).toHaveBeenCalledWith({ kind: 'close-terminal', tabId: 'term-1' })
    expect(mocks.closeTerminalTab).not.toHaveBeenCalled()
  })
})

describe('the main window, doing what a project window asked', () => {
  it('makes the terminal with the id the window gave it, and starts it', async () => {
    await expect(
      runResearchWindowAction({ kind: 'create-terminal', workspaceId: 'wt-1', tabId: 'uuid-1' })
    ).resolves.toEqual({ ok: true, tabId: 'uuid-1' })
    expect(mocks.createTab).toHaveBeenCalledWith(
      'wt-1',
      undefined,
      undefined,
      expect.objectContaining({ id: 'uuid-1', activate: false })
    )
    expect(mocks.mount).toHaveBeenCalledWith({ worktreeId: 'wt-1', tabIds: ['uuid-1'] })
  })

  it('closes without a second prompt and renames with its own actions', async () => {
    await runResearchWindowAction({ kind: 'close-terminal', tabId: 'term-1' })
    await runResearchWindowAction({ kind: 'rename-terminal', tabId: 'term-1', title: null })
    expect(mocks.closeTerminalTab).toHaveBeenCalledWith('term-1', {
      skipRunningProcessConfirm: true
    })
    expect(mocks.setTabCustomTitle).toHaveBeenCalledWith('term-1', null)
  })

  it('says when a terminal agent could not start', async () => {
    mocks.launchAgent.mockReturnValue(null)
    await expect(
      runResearchWindowAction({
        kind: 'launch-terminal-agent',
        workspaceId: 'wt-1',
        agent: 'claude'
      })
    ).resolves.toEqual({ ok: false, error: 'The agent could not start in a terminal.' })
  })
})
