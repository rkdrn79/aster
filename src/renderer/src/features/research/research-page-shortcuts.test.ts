// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchHomeProject } from './research-home-projects'

const calls = vi.hoisted(
  (): {
    order: string[]
    state: { activeWorktreeId: string | null; activeView: string; inside: boolean }
    project: unknown
  } => ({
    order: [],
    state: { activeWorktreeId: 'wt-a', activeView: 'research-hub', inside: true },
    project: null
  })
)

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      ...calls.state,
      activeWorkspaceExecutionHostId: null,
      setActiveView: (view: string) => calls.order.push(`active:${view}`)
    })
  }
}))
vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: () => 'local'
}))
vi.mock('@/lib/web-client-location', () => ({ isWebClientLocation: () => false }))
vi.mock('@/app-shell/compact-drawer-store', () => ({ useCompactDrawer: { getState: () => ({}) } }))
vi.mock('@/phone-shell/phone-navigation-store', () => ({
  usePhoneNavigation: { getState: () => ({}) }
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('./research-chat-launch', () => ({ launchResearchChat: vi.fn() }))
vi.mock('./research-window-surface', () => ({ researchWindowSideId: () => null }))
vi.mock('./research-navigation', () => ({
  selectResearchInsideProject: () => calls.state.inside,
  enterResearchWorkspace: (workspace: { id: string }) => calls.order.push(`enter:${workspace.id}`),
  openResearchView: (view: string) => calls.order.push(`view:${view}`),
  openResearchHome: (view?: string) => calls.order.push(`home:${view ?? 'terminal'}`)
}))
vi.mock('./research-home-projects', () => ({
  buildResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: calls.project, workspace: null })
}))

import { researchPanelDockLayout, useResearchPanelDock } from './research-panel-dock-store'
import { openResearchPageByIndex } from './research-page-shortcuts'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  hideResearchSpace,
  moveResearchItem
} from './research-sidebar-order'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'

const PROJECT: ResearchHomeProject = {
  key: 'project-a',
  name: 'Atlas',
  badgeColor: null,
  projectGroupId: null,
  lastVisitedAt: 0,
  workspaces: [
    {
      id: 'wt-a',
      executionHostId: undefined,
      name: 'Atlas',
      path: '/work/a',
      branch: 'main',
      isMain: true,
      isFolder: false,
      repoId: 'a',
      lastVisitedAt: 0
    }
  ]
}

function panelKinds(): string[] {
  const layout = researchPanelDockLayout('project-a')
  return layout.columns.flatMap((column) =>
    column.panelIds.map((id) => layout.panels[id]?.kind ?? '?')
  )
}

beforeEach(() => {
  localStorage.clear()
  useResearchSidebarTreeState.setState({ order: DEFAULT_RESEARCH_SIDEBAR_ORDER })
  useResearchPanelDock.setState({ layouts: {} })
  calls.order.length = 0
  calls.state = { activeWorktreeId: 'wt-a', activeView: 'research-hub', inside: true }
  calls.project = PROJECT
})

describe('⌘1 to ⌘7 inside a project', () => {
  it('opens Chat as the hub, with no panel', () => {
    openResearchPageByIndex(0)
    expect(calls.order).toEqual(['view:research-hub'])
    expect(panelKinds()).toEqual([])
  })

  it('opens Experiments as the Runs panel instead of the old page', () => {
    openResearchPageByIndex(1)
    expect(panelKinds()).toEqual(['runs'])
    expect(calls.order).toEqual(['view:research-hub'])
  })

  it.each([
    [2, 'manuscript'],
    [3, 'figures'],
    [4, 'rebuttal'],
    [5, 'library']
  ])('opens ⌘%i as the %s panel in the hub', (index, kind) => {
    openResearchPageByIndex(index)
    expect(panelKinds()).toEqual([kind])
    expect(calls.order).toEqual(['view:research-hub'])
  })

  it('opens ⌘7 as the Terminal panel beside the chat', () => {
    openResearchPageByIndex(6)
    expect(panelKinds()).toEqual(['terminal'])
    expect(calls.order).toEqual(['view:research-hub'])
  })

  it('stacks one panel per key without ever leaving the hub for a full page', () => {
    for (const index of [2, 3, 1, 2]) {
      openResearchPageByIndex(index)
    }
    expect(panelKinds()).toEqual(['manuscript', 'figures', 'runs'])
    expect(calls.order.every((entry) => entry === 'view:research-hub')).toBe(true)
  })

  it('does nothing for 8 and 9, which the tree has no row for', () => {
    openResearchPageByIndex(7)
    openResearchPageByIndex(8)
    expect(calls.order).toEqual([])
    expect(panelKinds()).toEqual([])
  })

  it('does nothing in Settings', () => {
    calls.state.activeView = 'settings'
    openResearchPageByIndex(2)
    expect(calls.order).toEqual([])
  })

  it('falls back to the full page for a folder the tree has no project for', () => {
    calls.project = null
    openResearchPageByIndex(2)
    openResearchPageByIndex(6)
    // Why the hub for Terminal: it has no page; it opens as a panel of the folder's own hub.
    expect(calls.order).toEqual(['view:research-writing', 'view:research-hub'])
  })
})

describe('⌘1 to ⌘7 follow the order the person arranged', () => {
  function arrange(
    change: (order: typeof DEFAULT_RESEARCH_SIDEBAR_ORDER) => typeof DEFAULT_RESEARCH_SIDEBAR_ORDER
  ): void {
    useResearchSidebarTreeState.setState((state) => ({ order: change(state.order) }))
  }

  it('opens what the row in that place is: a moved Terminal answers to ⌘1 ... ⌘2', () => {
    arrange((order) => moveResearchItem(order, 'terminal', 'top')!.order)
    openResearchPageByIndex(0)
    expect(panelKinds()).toEqual(['terminal'])
    openResearchPageByIndex(1)
    expect(calls.order).toEqual(['view:research-hub', 'view:research-hub'])
    expect(panelKinds()).toEqual(['terminal'])
  })

  it('moves the number of Chat when Chat is moved down', () => {
    arrange((order) => moveResearchItem(order, 'chat', 'down')!.order)
    openResearchPageByIndex(0)
    expect(panelKinds()).toEqual(['runs'])
    openResearchPageByIndex(1)
    expect(calls.order.every((entry) => entry === 'view:research-hub')).toBe(true)
  })

  it('counts only the spaces that show, and gives a hidden space no number', () => {
    arrange((order) => hideResearchSpace(hideResearchSpace(order, 'figures'), 'rebuttal'))
    // Chats, Experiments, Writing, Library, Terminal.
    openResearchPageByIndex(3)
    expect(panelKinds()).toEqual(['library'])
    openResearchPageByIndex(4)
    expect(panelKinds()).toEqual(['library', 'terminal'])
    calls.order.length = 0
    openResearchPageByIndex(5)
    openResearchPageByIndex(6)
    expect(calls.order).toEqual([])
  })

  it('leaves Home alone: its three rows keep their numbers', () => {
    arrange((order) => moveResearchItem(order, 'terminal', 'top')!.order)
    calls.state.inside = false
    openResearchPageByIndex(0)
    expect(calls.order).toEqual(['home:terminal'])
  })
})

describe('⌘1 to ⌘3 on Home', () => {
  it('opens Home, Deadlines and Compute, and stops there', () => {
    calls.state.inside = false
    for (const index of [0, 1, 2, 3, 6]) {
      openResearchPageByIndex(index)
    }
    expect(calls.order).toEqual([
      'home:terminal',
      'home:research-deadlines',
      'home:research-compute'
    ])
  })
})
