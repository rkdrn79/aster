// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'

type Shared = { insideProject: boolean; sideId: string | null; openSettingsPage: () => void }
const shared = vi.hoisted<Shared>(() => ({
  insideProject: true,
  sideId: null,
  openSettingsPage: vi.fn()
}))

vi.mock('@/store', () => {
  const state = {
    get openSettingsPage() {
      return shared.openSettingsPage
    },
    keybindings: undefined
  }
  return {
    useAppStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
      getState: () => state
    })
  }
})
vi.mock('@/hooks/useShortcutLabel', () => ({ useOptionalShortcutLabel: () => '⌘,' }))
vi.mock('./research-navigation', () => ({
  selectResearchInsideProject: () => shared.insideProject,
  enterResearchWorkspace: vi.fn()
}))
vi.mock('./research-workspace-context', () => ({
  selectResearchWorkspaceContext: () => ({
    workspaceName: 'main',
    workspacePath: '/work/atlas',
    hostId: 'local'
  })
}))
vi.mock('./research-home-projects', () => ({
  useResearchActiveProject: () => ({
    project: { name: 'Atlas', badgeColor: null, workspaces: [] },
    workspace: { id: 'wt', branch: 'main' }
  })
}))
vi.mock('./research-new-worktree', () => ({
  canCreateResearchWorktree: () => true,
  openResearchNewWorktree: vi.fn()
}))
vi.mock('./research-host-label', () => ({ useRemoteHostLabel: () => null }))
vi.mock('./research-window-surface', () => ({ researchWindowSideId: () => shared.sideId }))
vi.mock('./ResearchProjectMonogram', () => ({ ResearchProjectMonogram: () => null }))

import { ResearchWorkspaceShortcut } from './ResearchWorkspaceShortcut'

function renderFooter(): void {
  render(
    <TooltipProvider>
      <ResearchWorkspaceShortcut />
    </TooltipProvider>
  )
}

beforeEach(() => {
  shared.insideProject = true
  shared.sideId = null
  vi.mocked(shared.openSettingsPage).mockClear()
})

afterEach(cleanup)

describe('ResearchWorkspaceShortcut footer', () => {
  it('puts a Settings gear beside the project footer, and it opens Settings', () => {
    renderFooter()
    expect(screen.getByRole('button', { name: /^Workspace: main in Atlas/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    expect(shared.openSettingsPage).toHaveBeenCalledTimes(1)
  })

  it('keeps the gear on the home screen, where there is no project footer', () => {
    shared.insideProject = false
    renderFooter()
    expect(screen.queryByRole('button', { name: /^Workspace:/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy()
  })

  it("leaves Settings to the main window in a project side's footer", () => {
    shared.sideId = 'side-1'
    renderFooter()
    expect(screen.getByRole('button', { name: /^Workspace: main in Atlas/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull()
    cleanup()
    shared.insideProject = false
    renderFooter()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('names the shortcut in the tooltip', async () => {
    renderFooter()
    const gear = screen.getByRole('button', { name: 'Settings' })
    fireEvent.pointerMove(gear)
    fireEvent.focus(gear)
    expect((await screen.findAllByText('Settings (⌘,)')).length).toBeGreaterThan(0)
  })
})
