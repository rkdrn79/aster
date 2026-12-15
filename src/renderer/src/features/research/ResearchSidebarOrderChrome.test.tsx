// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const shared = vi.hoisted(() => ({
  open: { openResearchSpace: vi.fn(), openResearchExperiments: vi.fn() },
  openView: vi.fn()
}))

vi.mock('@/store', () => {
  const state = {
    activeView: 'research-hub',
    activeWorktreeId: 'wt-a',
    settings: null,
    openSettingsPage: vi.fn(),
    openMobilePage: vi.fn()
  }
  return {
    useAppStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
      getState: () => state
    })
  }
})
vi.mock('./research-navigation', () => ({
  selectResearchInsideProject: () => false,
  openResearchView: shared.openView
}))
vi.mock('./research-workspace-context', () => ({
  selectResearchWorkspaceContext: () => ({ hostId: null, workspacePath: null })
}))
vi.mock('./research-adopt-conversation', () => ({ startResearchAdoptInBackground: vi.fn() }))
vi.mock('./ResearchLayoutMigrateDialog', () => ({ ResearchLayoutMigrateDialog: () => null }))
vi.mock('@/components/settings/upstream-settings-visibility', () => ({
  isUpstreamOnlySettingsSection: () => true
}))
vi.mock('./research-sidebar-open', () => ({
  openResearchSpace: shared.open.openResearchSpace,
  openResearchExperiments: shared.open.openResearchExperiments
}))
vi.mock('./research-home-projects', () => ({
  useResearchActiveProject: () => ({
    project: {
      key: 'a',
      name: 'Atlas',
      badgeColor: null,
      workspaces: [{ id: 'wt-a', executionHostId: undefined }]
    },
    workspace: { id: 'wt-a', name: 'Atlas', executionHostId: undefined }
  })
}))
vi.mock('./research-host-label', () => ({ useRemoteHostLabel: () => null }))
vi.mock('./research-panel-dock-store', () => ({
  useResearchPanelDockLayout: () => ({
    panels: {},
    columns: [],
    focusedColumnId: null,
    width: null
  })
}))
vi.mock('./research-side-sidebar', () => ({
  toggleResearchSideSidebar: vi.fn(),
  useResearchSideSidebarCollapsed: () => true
}))
vi.mock('./ResearchNavigation', () => ({ ResearchNavigation: () => null }))
vi.mock('./ResearchWorkspaceShortcut', () => ({ ResearchWorkspaceShortcut: () => null }))
vi.mock('./ResearchNavigationProjectRow', () => ({
  useResearchSideFocus: (select: (value: { focused: boolean }) => unknown) =>
    select({ focused: false })
}))
vi.mock('./ResearchProjectSwitcher', () => ({
  ResearchProjectSwitcher: ({ children }: { children: React.ReactNode }) => children
}))
vi.mock('./ResearchProjectMonogram', () => ({ ResearchProjectMonogram: () => null }))
vi.mock('@/components/terminal-pane/use-system-prefers-dark', () => ({
  useSystemPrefersDark: () => false
}))
vi.mock('@/lib/left-sidebar-appearance', () => ({
  resolveLeftSidebarStyleVariables: () => ({})
}))

import { TooltipProvider } from '@/components/ui/tooltip'
import { ResearchOptionsMenu } from './ResearchOptionsMenu'
import { ResearchSideSidebar } from './ResearchSideSidebar'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  hideResearchSpace,
  moveResearchItem
} from './research-sidebar-order'
import { useResearchOrderAnnouncement } from './research-sidebar-order-actions'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'

beforeEach(() => {
  localStorage.clear()
  useResearchSidebarTreeState.setState({ overrides: {}, order: DEFAULT_RESEARCH_SIDEBAR_ORDER })
  useResearchOrderAnnouncement.setState({ message: '' })
  Object.assign(window, {
    api: { researchWindow: { sideCommand: vi.fn() }, researchProjectLayout: {} }
  })
})
afterEach(cleanup)

function openMenu(): void {
  fireEvent.pointerDown(screen.getByRole('button', { name: 'More options' }), {
    button: 0,
    ctrlKey: false
  })
}

function arrange(
  change: (order: typeof DEFAULT_RESEARCH_SIDEBAR_ORDER) => typeof DEFAULT_RESEARCH_SIDEBAR_ORDER
): void {
  act(() => useResearchSidebarTreeState.setState((state) => ({ order: change(state.order) })))
}

describe('the sidebar "⋯" menu: Reset order and Show hidden', () => {
  it('has Reset order, off while the order is the default', () => {
    render(<ResearchOptionsMenu />)
    openMenu()
    const reset = screen.getByRole('menuitem', { name: 'Reset order' })
    expect(reset.getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByRole('menuitem', { name: 'Show hidden' })).toBeNull()
  })

  it('resets the order, keeps what is hidden hidden, and says so', () => {
    arrange((order) =>
      hideResearchSpace(moveResearchItem(order, 'terminal', 'top')!.order, 'library')
    )
    render(<ResearchOptionsMenu />)
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reset order' }))
    const { order } = useResearchSidebarTreeState.getState()
    expect(order.items).toEqual(DEFAULT_RESEARCH_SIDEBAR_ORDER.items)
    expect(order.hidden).toEqual(['library'])
    expect(useResearchOrderAnnouncement.getState().message).toBe('Sidebar order reset')
  })

  it('lists the hidden spaces under Show hidden and brings one back where it was', () => {
    arrange((order) =>
      hideResearchSpace(
        hideResearchSpace(moveResearchItem(order, 'library', 'top')!.order, 'library'),
        'rebuttal'
      )
    )
    render(<ResearchOptionsMenu />)
    openMenu()
    const trigger = screen.getByRole('menuitem', { name: 'Show hidden' })
    fireEvent.keyDown(trigger, { key: 'ArrowRight' })
    const names = screen
      .getAllByRole('menuitem')
      .map((entry) => entry.textContent)
      .filter((name) => name === 'Library' || name === 'Rebuttal')
    expect(names).toEqual(['Library', 'Rebuttal'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Library' }))
    const { order } = useResearchSidebarTreeState.getState()
    expect(order.hidden).toEqual(['rebuttal'])
    expect(order.items[0]).toBe('library')
    expect(useResearchOrderAnnouncement.getState().message).toBe('Library shown in all projects')
  })
})

describe("a project side's rail", () => {
  const railLabels = (): string[] =>
    [...document.querySelectorAll('nav button[aria-label]')]
      .map((button) => button.getAttribute('aria-label') ?? '')
      .filter((label) => !/switch project|full sidebar|^Close/.test(label))

  it('lists the pages in the same order as the full sidebar', () => {
    render(
      <TooltipProvider>
        <ResearchSideSidebar />
      </TooltipProvider>
    )
    expect(railLabels()).toEqual([
      'Chat',
      'Experiments',
      'Writing',
      'Figures',
      'Rebuttal',
      'Library',
      'Terminal'
    ])
  })

  it('follows a move and leaves out a hidden space', () => {
    arrange((order) =>
      hideResearchSpace(moveResearchItem(order, 'terminal', 'top')!.order, 'figures')
    )
    render(
      <TooltipProvider>
        <ResearchSideSidebar />
      </TooltipProvider>
    )
    expect(railLabels()).toEqual([
      'Terminal',
      'Chat',
      'Experiments',
      'Writing',
      'Rebuttal',
      'Library'
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Terminal' }))
    expect(shared.open.openResearchSpace).toHaveBeenCalledWith(expect.anything(), 'terminal')
    arrange((order) => moveResearchItem(order, 'chat', 'top')!.order)
    expect(railLabels().slice(0, 2)).toEqual(['Chat', 'Terminal'])
  })
})
