import { beforeEach, expect, it, vi } from 'vitest'
import type { AppShortcutState, ShortcutDispatchInput } from './app-command-handlers'

const mocks = vi.hoisted(() => ({
  dockTakesChord: false,
  cycle: vi.fn<(direction: 'back' | 'forward') => boolean>(),
  history: vi.fn<(direction: 'back' | 'forward') => void>()
}))

vi.mock('../store', () => ({
  useAppStore: Object.assign(vi.fn(), { getState: () => ({}) })
}))
vi.mock('@/lib/floating-workspace-terminal-actions', () => ({
  isFloatingWorkspacePanelFocused: () => false
}))
vi.mock('@/lib/terminal-shortcut-capture-notification', () => ({
  showTerminalShortcutCaptureNotification: vi.fn()
}))
vi.mock('@/features/research/research-history-store', () => ({ goLayoutHistory: mocks.history }))
vi.mock('@/features/research/research-panel-tab-cycle', () => ({
  cycleResearchPanelTabOnHistoryChord: mocks.cycle
}))

import { createAppCommandHandlers } from './app-command-handlers'

function state(): AppShortcutState {
  return {
    activeView: 'research-hub',
    activeWorktreeId: 'repo::/main',
    actions: {
      toggleRightSidebar: vi.fn(),
      setRightSidebarOpen: vi.fn(),
      setRightSidebarTab: vi.fn(),
      showRightSidebarFiles: vi.fn(),
      showRightSidebarSearch: vi.fn(),
      openDiffNotesSendMenuForActiveWorktree: vi.fn()
    },
    creationLayoutActive: false,
    floatingTerminalEnabled: false,
    floatingTerminalOpen: false,
    floatingVisibleTabCount: 0,
    keybindings: {},
    openFloatingWorkspaceMaximized: vi.fn(),
    pluginCommands: [],
    setFloatingTerminalOpen: vi.fn(),
    terminalShortcutPolicy: 'orca-first',
    workspaceChromeActive: true
  }
}

function input(): ShortcutDispatchInput {
  return { target: null, defaultPrevented: false, preventDefault: vi.fn() }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.cycle.mockImplementation(() => mocks.dockTakesChord)
})

it('lets the research dock switch tabs on the history chord, and goes back elsewhere', () => {
  mocks.dockTakesChord = true
  expect(createAppCommandHandlers(state(), input()).get('worktree.history.back')?.()).toBe(true)
  expect(mocks.cycle).toHaveBeenCalledWith('back')
  expect(mocks.history).not.toHaveBeenCalled()

  mocks.dockTakesChord = false
  createAppCommandHandlers(state(), input()).get('worktree.history.forward')?.()
  expect(mocks.history).toHaveBeenCalledWith('forward')
})
