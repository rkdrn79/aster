// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'
import type { ResearchHomeProject } from './research-home-projects'

type TestDockLayout = {
  panels: Record<string, { id: string; kind: string; target: string | null; revision: number }>
  columns: { id: string; panelIds: string[]; activeId: string; weight: number }[]
  focusedColumnId: string | null
  width: null
}

/** The hub's dock with nothing open. */
function emptyLayout(): TestDockLayout {
  return { panels: {}, columns: [], focusedColumnId: null, width: null }
}

const shared = vi.hoisted(() => ({
  open: {
    openResearchSpace: vi.fn(),
    openResearchExperiments: vi.fn(),
    openResearchExperiment: vi.fn(),
    openResearchExperimentChat: vi.fn(),
    openResearchConversation: vi.fn(),
    openResearchProjectHub: vi.fn(),
    openResearchTreeHome: vi.fn(),
    startResearchHubChat: vi.fn()
  },
  view: 'research-hub',
  layout: emptyLayout()
}))

vi.mock('@/store', () => {
  const state = {
    get activeView() {
      return shared.view
    },
    activeWorktreeId: 'wt-a',
    agentStatusByPaneKey: {},
    keybindings: undefined
  }
  return {
    useAppStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
      getState: () => state
    })
  }
})
vi.mock('./research-navigation', () => ({ selectResearchInsideProject: () => true }))
vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: () => 'local'
}))
vi.mock('./research-sidebar-open', () => ({
  ...shared.open,
  researchProjectWorkspace: (entry: ResearchHomeProject) => entry.workspaces[0],
  researchSpaceWindowPage: () => 'research-writing'
}))
vi.mock('./use-research-home-activity', () => ({
  useResearchHomeActivity: () =>
    new Map([
      ['a', { experiments: 2, running: 1, stalled: 0, failed: 0, lastActivityAt: 0 }],
      ['b', { experiments: 0, running: 0, stalled: 1, failed: 1, lastActivityAt: 0 }]
    ])
}))
vi.mock('./research-panel-dock-store', () => ({
  useResearchPanelDockLayout: () => shared.layout,
  followResearchPanelDockFromOtherWindows: () => undefined
}))
vi.mock('./research-records-store', () => ({ useResearchRecords: () => null }))
vi.mock('./research-experiment-manage', () => ({
  toggleArchiveResearchExperiment: vi.fn(),
  renameResearchExperiment: vi.fn(),
  openResearchExperimentInNewWindow: vi.fn(),
  findResearchExperimentRecord: vi.fn()
}))
vi.mock('./research-experiment-delete', () => ({ useDeleteResearchExperiment: () => vi.fn() }))
vi.mock('./research-page-window-open', () => ({
  canOpenResearchPageWindows: () => true,
  openResearchPageInNewWindow: vi.fn(),
  researchPageDragProps: () => ({ draggable: true }),
  researchProjectDragProps: () => ({ draggable: true })
}))
vi.mock('./use-research-experiment-sync', () => ({ useResearchExperimentSync: () => null }))
vi.mock('./research-experiment-create', () => ({ createResearchExperiment: vi.fn() }))
vi.mock('./research-workspace-context', () => ({ selectResearchWorkspaceContext: () => ({}) }))
vi.mock('./research-conversation-link', () => ({ linkResearchConversation: vi.fn() }))
vi.mock('./research-host-label', () => ({ useRemoteHostLabel: () => null }))
vi.mock('./research-deadline-nav-badge', () => ({ ResearchDeadlineNavBadge: () => null }))
vi.mock('./ResearchOptionsMenu', () => ({ ResearchOptionsMenu: () => null }))
vi.mock('./research-home-project-actions', () => ({
  ResearchProjectMenuItems: () => <div role="menuitem">Rename…</div>,
  useResearchProjectRename: () => ({ open: vi.fn(), dialog: null }),
  useResearchFolderProjectRemoval: () => ({ open: vi.fn(), dialog: null })
}))
vi.mock('./ResearchSlackProjectDialog', () => ({ ResearchSlackProjectDialog: () => null }))
vi.mock('./ResearchWandbProjectDialog', () => ({ ResearchWandbProjectDialog: () => null }))
vi.mock('./ResearchProjectSwitcher', () => ({
  ResearchProjectSwitcher: ({ children }: { children: React.ReactNode }) => children
}))
vi.mock('./ResearchAgentPicker', () => ({
  ResearchAgentPickerMenuItems: () => <div role="menuitem">Claude</div>
}))
vi.mock('./ResearchNavigationProjectRow', () => ({
  CloseColumnButton: () => null,
  ResearchColumnFocusMark: () => null
}))
vi.mock('./research-split-open', () => ({ closeResearchSplitMainColumn: vi.fn() }))
vi.mock('./ResearchConversationRow', () => ({
  ResearchConversationRow: ({
    tab,
    active,
    onSelect
  }: {
    tab: Tab
    active: boolean
    onSelect: () => void
  }) => (
    <button
      type="button"
      tabIndex={-1}
      aria-current={active ? 'true' : undefined}
      onClick={onSelect}
    >
      {tab.label}
    </button>
  )
}))

vi.mock('./use-research-sidebar-tree', async () => {
  const tree = await import('./research-sidebar-tree')
  const state = await import('./research-sidebar-tree-state')
  const orderModule = await import('./research-sidebar-order')
  const fixtures = await import('./research-sidebar-tree.fixtures')
  return {
    useResearchSidebarTreeRows: (options: { withHome: boolean; pinned: boolean }) => {
      const overrides = state.useResearchSidebarTreeState((value) => value.overrides)
      const order = state.useResearchSidebarTreeState((value) => value.order)
      const projects = orderModule.applyResearchProjectOrder(fixtures.PROJECTS, order.projects)
      return {
        rows: tree.buildResearchTreeRows({
          projects,
          activeProjectKey: 'a',
          pinnedProjectKey: options.pinned ? 'a' : null,
          withHome: options.withHome,
          canCreateExperiments: true,
          overrides,
          order,
          conversations: (entry) => (entry.key === 'a' ? fixtures.CHATS : []),
          experiments: () => []
        }),
        projects,
        activeProject: fixtures.PROJECTS[0],
        activeWorkspaceId: 'wt-a',
        hubSessionId: 'session-chat-2'
      }
    }
  }
})

import { ResearchSidebarTree } from './ResearchSidebarTree'
import { useResearchOrderAnnouncement } from './research-sidebar-order-actions'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  hideResearchSpace,
  moveResearchItem
} from './research-sidebar-order'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'

const ROW_HEIGHT = 30

/** happy-dom has no layout: stack every tree row 30px apart, and group boxes around their rows. */
function stackRows(): void {
  const rowTop = (element: Element): number => {
    const all = [...document.querySelectorAll('[data-tree-id]')]
    return all.indexOf(element) * ROW_HEIGHT
  }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    let top = 0
    let height = 0
    if (this.dataset.treeId !== undefined) {
      top = rowTop(this)
      height = ROW_HEIGHT - 2
    } else if (this.dataset.treeProjectGroup !== undefined) {
      const rows = [...this.querySelectorAll('[data-tree-id]')]
      top = rowTop(rows[0])
      height = rowTop(rows.at(-1)!) + ROW_HEIGHT - 2 - top
    }
    return {
      top,
      bottom: top + height,
      left: 0,
      right: 200,
      width: 200,
      height,
      x: 0,
      y: top,
      toJSON: () => ({})
    }
  })
}

beforeEach(() => {
  localStorage.clear()
  useResearchSidebarTreeState.setState({ overrides: {}, order: DEFAULT_RESEARCH_SIDEBAR_ORDER })
  useResearchOrderAnnouncement.setState({ message: '' })
  shared.view = 'research-hub'
  for (const mock of Object.values(shared.open)) {
    mock.mockReset()
  }
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const item = (name: string | RegExp): HTMLElement => screen.getByRole('treeitem', { name })

/** The ids of one project's own rows (Chats, Experiments, the spaces), top to bottom. */
function projectRowIds(key: string): string[] {
  return [...document.querySelectorAll<HTMLElement>('[role=treeitem]')]
    .filter(
      (row) => row.getAttribute('aria-level') === '2' && row.dataset.treeId?.includes(`:${key}`)
    )
    .map((row) => row.dataset.treeId!)
}
const projectIds = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('[role=treeitem][data-tree-id^="project:"]')].map(
    (row) => row.dataset.treeId!
  )
const status = (): string => screen.getByRole('status').textContent ?? ''

const DEFAULT_ROWS = [
  'chats:a',
  'experiments:a',
  'space:a:writing',
  'space:a:figures',
  'space:a:rebuttal',
  'space:a:library'
]

describe('sidebar order: Alt+Up and Alt+Down', () => {
  it('moves a space and keeps the keyboard on it', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const figures = item('Figures')
    figures.focus()
    fireEvent.keyDown(figures, { key: 'ArrowUp', altKey: true })
    expect(projectRowIds('a')).toEqual([
      'chats:a',
      'experiments:a',
      'space:a:figures',
      'space:a:writing',
      'space:a:rebuttal',
      'space:a:library'
    ])
    expect(document.activeElement).toBe(item('Figures'))
    expect(useResearchSidebarTreeState.getState().order.items.slice(2, 4)).toEqual([
      'figures',
      'writing'
    ])
    fireEvent.keyDown(item('Figures'), { key: 'ArrowDown', altKey: true })
    expect(projectRowIds('a')).toEqual(DEFAULT_ROWS)
  })

  it('says where the row went, and when it cannot go further', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.keyDown(item('Rebuttal'), { key: 'ArrowDown', altKey: true })
    expect(status()).toBe('Moved Rebuttal to position 6 of 6')
    fireEvent.keyDown(item('Rebuttal'), { key: 'ArrowDown', altKey: true })
    expect(status().trim()).toBe('Rebuttal is already last')
    fireEvent.keyDown(item('Chats'), { key: 'ArrowUp', altKey: true })
    expect(status()).toBe('Chats is already first')
    expect(projectRowIds('a')[0]).toBe('chats:a')
  })

  it('moves Chats and Experiments like the spaces, with the chats under Chats along', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.keyDown(item('Chats'), { key: 'ArrowDown', altKey: true })
    expect(projectRowIds('a').slice(0, 2)).toEqual(['experiments:a', 'chats:a'])
    const rows = [...document.querySelectorAll<HTMLElement>('[role=treeitem]')].map(
      (row) => row.dataset.treeId
    )
    expect(rows.indexOf('chat:a:chat-1')).toBe(rows.indexOf('chats:a') + 1)
  })

  it('moves a project among the projects, and a project row among rows of its own kind only', () => {
    render(<ResearchSidebarTree pinned={false} />)
    expect(projectIds()).toEqual(['project:a', 'project:b'])
    const atlas = item('Atlas, 1 running')
    fireEvent.keyDown(atlas, { key: 'ArrowDown', altKey: true })
    expect(projectIds()).toEqual(['project:b', 'project:a'])
    expect(useResearchSidebarTreeState.getState().order.projects).toEqual(['b', 'a'])
    expect(status()).toBe('Moved Atlas to position 2 of 2')
    expect(document.activeElement).toBe(item('Atlas, 1 running'))
    fireEvent.keyDown(item('Atlas, 1 running'), { key: 'ArrowDown', altKey: true })
    expect(projectIds()).toEqual(['project:b', 'project:a'])
  })

  it('leaves Home, Deadlines and chats where they are', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.keyDown(item('Compute'), { key: 'ArrowUp', altKey: true })
    expect(useResearchSidebarTreeState.getState().order).toEqual(DEFAULT_RESEARCH_SIDEBAR_ORDER)
    expect(localStorage.length).toBe(0)
    expect(screen.queryByRole('status')?.textContent).toBe('')
  })

  it("leaves plain, Shift and Ctrl arrows to the tree's own walking", () => {
    render(<ResearchSidebarTree pinned={false} />)
    const writing = item('Writing')
    writing.focus()
    fireEvent.keyDown(writing, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(item('Experiments'))
    fireEvent.keyDown(item('Experiments'), { key: 'ArrowDown', altKey: true, shiftKey: true })
    fireEvent.keyDown(item('Experiments'), { key: 'ArrowDown', altKey: true, ctrlKey: true })
    expect(projectRowIds('a')).toEqual(DEFAULT_ROWS)
  })

  it('moves the rows of a side too, which has no project row', () => {
    render(<ResearchSidebarTree pinned />)
    fireEvent.keyDown(item('Library'), { key: 'ArrowUp', altKey: true })
    const labels = screen
      .getAllByRole('treeitem')
      .filter((row) => row.getAttribute('aria-level') === '1')
      .map((row) => row.dataset.treeId)
    expect(labels.slice(-3)).toEqual(['space:a:figures', 'space:a:library', 'space:a:rebuttal'])
  })
})

describe('sidebar order: shortcut hints follow the rows', () => {
  it('shows the number a row has now, and none for a hidden space', () => {
    useResearchSidebarTreeState.setState({
      order: moveResearchItem(DEFAULT_RESEARCH_SIDEBAR_ORDER, 'library', 'top')!.order
    })
    render(<ResearchSidebarTree pinned={false} />)
    expect(item('Library').getAttribute('title')).toMatch(/^Library \(.*1\)$/)
    expect(item('Chats').getAttribute('title')).toMatch(/^Chats \(.*2\)$/)
    expect(item('Rebuttal').getAttribute('title')).toMatch(/^Rebuttal \(.*6\)$/)
  })

  it('renumbers after a move and after a space is hidden', () => {
    render(<ResearchSidebarTree pinned={false} />)
    expect(item('Writing').getAttribute('title')).toMatch(/3\)$/)
    fireEvent.keyDown(item('Writing'), { key: 'ArrowDown', altKey: true })
    expect(item('Writing').getAttribute('title')).toMatch(/4\)$/)
    expect(item('Figures').getAttribute('title')).toMatch(/3\)$/)
    act(() =>
      useResearchSidebarTreeState.setState((state) => ({
        order: hideResearchSpace(state.order, 'figures')
      }))
    )
    expect(item('Writing').getAttribute('title')).toMatch(/3\)$/)
    expect(item('Library').getAttribute('title')).toMatch(/5\)$/)
    expect(screen.queryByRole('treeitem', { name: 'Figures' })).toBeNull()
  })
})

describe('sidebar order: the row menu', () => {
  function menuNames(): string[] {
    return screen.getAllByRole('menuitem').map((entry) => entry.textContent ?? '')
  }

  it('lists Move up, Move down, Move to top, Hide and Reset on a space', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('Figures'), { button: 2, clientX: 20, clientY: 40 })
    expect(menuNames().map((name) => name.replace(/(⌥|Alt\+).*$/, ''))).toEqual([
      'Open in new window',
      'Move up',
      'Move down',
      'Move to top',
      'Hide in all projects',
      'Reset order'
    ])
    expect(screen.getByRole('menuitem', { name: /Move up/ }).textContent).toMatch(/(⌥|Alt\+)↑/)
  })

  it('moves the row, says so, and puts the keyboard back on it', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('Library'), { button: 2, clientX: 20, clientY: 40 })
    fireEvent.click(screen.getByRole('menuitem', { name: /Move to top/ }))
    expect(projectRowIds('a')[0]).toBe('space:a:library')
    expect(status()).toBe('Moved Library to position 1 of 6')
  })

  it('turns off Move up and Move to top on the first row, and Move down on the last', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('Chats'), { button: 2, clientX: 20, clientY: 40 })
    expect(screen.getByRole('menuitem', { name: /Move up/ }).getAttribute('aria-disabled')).toBe(
      'true'
    )
    expect(
      screen.getByRole('menuitem', { name: /Move to top/ }).getAttribute('aria-disabled')
    ).toBe('true')
    expect(
      screen.getByRole('menuitem', { name: /Move down/ }).getAttribute('aria-disabled')
    ).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Hide in all projects' })).toBeNull()
    cleanup()
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('Library'), { button: 2, clientX: 20, clientY: 40 })
    expect(screen.getByRole('menuitem', { name: /Move down/ }).getAttribute('aria-disabled')).toBe(
      'true'
    )
  })

  it("offers Hide in all projects from a space row's ⋯ button and from the Menu key", () => {
    render(<ResearchSidebarTree pinned={false} />)
    const more = screen.getByRole('button', { name: 'Actions for Rebuttal' })
    expect(more.tabIndex).toBe(-1)
    fireEvent.pointerDown(more, { button: 0, ctrlKey: false })
    expect(menuNames()).toContain('Hide in all projects')
    cleanup()
    render(<ResearchSidebarTree pinned={false} />)
    item('Rebuttal').focus()
    fireEvent.keyDown(item('Rebuttal'), { key: 'ContextMenu' })
    expect(menuNames()).toContain('Hide in all projects')
  })

  it('hides a space from the sidebar, and Reset order brings the order back', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('Rebuttal'), { button: 2, clientX: 20, clientY: 40 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Hide in all projects' }))
    expect(screen.queryByRole('treeitem', { name: 'Rebuttal' })).toBeNull()
    expect(status()).toBe('Rebuttal hidden in all projects')
    expect(useResearchSidebarTreeState.getState().order.hidden).toEqual(['rebuttal'])

    fireEvent.keyDown(item('Library'), { key: 'ArrowUp', altKey: true })
    fireEvent.contextMenu(item('Chats'), { button: 2, clientX: 20, clientY: 40 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reset order' }))
    expect(projectRowIds('a')).toEqual([
      'chats:a',
      'experiments:a',
      'space:a:writing',
      'space:a:figures',
      'space:a:library'
    ])
    expect(status()).toBe('Sidebar order reset')
    expect(useResearchSidebarTreeState.getState().order.items).toEqual(
      DEFAULT_RESEARCH_SIDEBAR_ORDER.items
    )
  })

  it('has Reset order off while the order is the default', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('Figures'), { button: 2, clientX: 20, clientY: 40 })
    expect(
      screen.getByRole('menuitem', { name: 'Reset order' }).getAttribute('aria-disabled')
    ).toBe('true')
  })

  it('opens the same actions on a project row, without Hide', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('Atlas, 1 running'), { button: 2, clientX: 20, clientY: 40 })
    expect(menuNames().map((name) => name.replace(/(⌥|Alt\+).*$/, ''))).toEqual([
      'Move up',
      'Move down',
      'Move to top',
      'Reset order',
      'Rename…'
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: /Move down/ }))
    expect(projectIds()).toEqual(['project:b', 'project:a'])
  })

  it('adds the actions to the Chats menu from the row, not from its "+"', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('Chats'), { button: 2, clientX: 20, clientY: 40 })
    expect(menuNames().map((name) => name.replace(/(⌥|Alt\+).*$/, ''))).toEqual([
      'Claude',
      'Move up',
      'Move down',
      'Move to top',
      'Reset order'
    ])
    fireEvent.keyDown(document.body, { key: 'Escape' })
    cleanup()
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.pointerDown(screen.getByRole('button', { name: 'New chat in Atlas' }), {
      button: 0,
      ctrlKey: false
    })
    fireEvent.click(screen.getByRole('button', { name: 'New chat in Atlas' }))
    expect(screen.queryByRole('menuitem', { name: /Move up/ })).toBeNull()
  })

  it('reaches the menu from the keyboard with Shift+F10 on a space', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const figures = item('Figures')
    figures.focus()
    fireEvent.keyDown(figures, { key: 'F10', shiftKey: true })
    expect(screen.getByRole('menuitem', { name: /Move up/ })).toBeTruthy()
  })
})

function gripOf(id: string): HTMLElement {
  const grip = document.querySelector<HTMLElement>(`[data-tree-id="${id}"] [data-tree-grip]`)
  if (!grip) {
    throw new Error(`no grip on ${id}`)
  }
  return grip
}
const pointer = (type: 'pointermove' | 'pointerup', y: number, x = 0): void => {
  act(() => {
    window.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }))
  })
}
const press = (id: string, y: number): void => {
  fireEvent.pointerDown(gripOf(id), { button: 0, clientX: 0, clientY: y, isPrimary: true })
}
const dropLine = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-tree-drop-line]')

describe('sidebar order: dragging the grip', () => {
  beforeEach(stackRows)

  it('shows a grip on rows that can move, and none on Home or a chat', () => {
    render(<ResearchSidebarTree pinned={false} />)
    for (const id of ['project:a', 'chats:a', 'experiments:a', 'space:a:library']) {
      expect(document.querySelector(`[data-tree-id="${id}"] [data-tree-grip]`)).not.toBeNull()
    }
    for (const id of ['home', 'compute', 'chat:a:chat-1']) {
      expect(document.querySelector(`[data-tree-id="${id}"] [data-tree-grip]`)).toBeNull()
    }
    const grip = gripOf('space:a:library')
    expect(grip.getAttribute('aria-hidden')).toBe('true')
    // Why: it fades in and out, and does so without motion when the person asked for none.
    expect(grip.className).toContain('motion-reduce:transition-none')
    expect(grip.className).toContain('opacity-0')
  })

  it('drags a space to a new place, drawing one thin line where it would land', () => {
    render(<ResearchSidebarTree pinned={false} />)
    press('space:a:library', 344)
    pointer('pointermove', 240)
    // Writing's row top is 240; the line sits on it, one pixel up so it centres in the gap.
    expect(dropLine()?.style.top).toBe('239px')
    expect(dropLine()?.style.width).toBe('200px')
    expect(dropLine()?.className).toContain('h-0.5')
    expect(projectRowIds('a')).toEqual(DEFAULT_ROWS)
    pointer('pointerup', 240)
    expect(dropLine()).toBeNull()
    expect(projectRowIds('a')).toEqual([
      'chats:a',
      'experiments:a',
      'space:a:library',
      'space:a:writing',
      'space:a:figures',
      'space:a:rebuttal'
    ])
    expect(status()).toBe('Moved Library to position 3 of 6')
    expect(item('Library').getAttribute('title')).toMatch(/3\)$/)
  })

  it('dims the row being dragged and what is open under it', () => {
    render(<ResearchSidebarTree pinned={false} />)
    press('chats:a', 134)
    pointer('pointermove', 200)
    const dragged = [...document.querySelectorAll<HTMLElement>('[data-tree-dragging]')].map(
      (row) => row.dataset.treeId
    )
    expect(dragged).toEqual(['chats:a', 'chat:a:chat-1', 'chat:a:chat-2'])
    pointer('pointerup', 200)
    expect(document.querySelector('[data-tree-dragging]')).toBeNull()
  })

  it('draws no line, and moves nothing, where the row already is', () => {
    render(<ResearchSidebarTree pinned={false} />)
    press('space:a:figures', 284)
    pointer('pointermove', 270)
    expect(dropLine()).toBeNull()
    pointer('pointermove', 300)
    expect(dropLine()).toBeNull()
    pointer('pointerup', 300)
    expect(projectRowIds('a')).toEqual(DEFAULT_ROWS)
    expect(localStorage.length).toBe(0)
  })

  it('keeps a click a click: a few pixels of travel do not start a drag', () => {
    render(<ResearchSidebarTree pinned={false} />)
    press('space:a:figures', 284)
    pointer('pointermove', 287, 2)
    expect(dropLine()).toBeNull()
    pointer('pointerup', 287, 2)
    fireEvent.click(gripOf('space:a:figures'))
    expect(shared.open.openResearchSpace).not.toHaveBeenCalled()
    expect(projectRowIds('a')).toEqual(DEFAULT_ROWS)
    fireEvent.click(item('Figures'))
    expect(shared.open.openResearchSpace).toHaveBeenCalledTimes(1)
  })

  it('starts after the pointer has travelled five pixels', () => {
    render(<ResearchSidebarTree pinned={false} />)
    press('space:a:library', 344)
    pointer('pointermove', 372)
    expect(dropLine()).toBeNull()
    pointer('pointermove', 240)
    expect(dropLine()).not.toBeNull()
    pointer('pointerup', 240)
  })

  it('cancels with Escape, and when the pointer is cancelled', () => {
    render(<ResearchSidebarTree pinned={false} />)
    press('space:a:library', 344)
    pointer('pointermove', 240)
    expect(dropLine()).not.toBeNull()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(dropLine()).toBeNull()
    pointer('pointerup', 240)
    expect(projectRowIds('a')).toEqual(DEFAULT_ROWS)

    press('space:a:library', 344)
    pointer('pointermove', 240)
    act(() => {
      window.dispatchEvent(new MouseEvent('pointercancel'))
    })
    expect(dropLine()).toBeNull()
    pointer('pointerup', 240)
    expect(projectRowIds('a')).toEqual(DEFAULT_ROWS)
  })

  it('stops a row at the ends of its own list however far the pointer goes', () => {
    render(<ResearchSidebarTree pinned={false} />)
    press('space:a:writing', 254)
    pointer('pointermove', 5000)
    pointer('pointerup', 5000)
    expect(projectRowIds('a').at(-1)).toBe('space:a:writing')
    expect(status()).toBe('Moved Writing to position 6 of 6')
    // Over the other project's rows, a space still only reorders among the spaces.
    expect(projectIds()).toEqual(['project:a', 'project:b'])
    expect(useResearchSidebarTreeState.getState().order.projects).toEqual([])

    press('space:a:writing', 344)
    pointer('pointermove', -400)
    pointer('pointerup', -400)
    expect(projectRowIds('a')[0]).toBe('space:a:writing')
  })

  it('drags a project among the projects, never into one', () => {
    render(<ResearchSidebarTree pinned={false} />)
    press('project:a', 104)
    // Inside Atlas's own rows, and then over Borealis's header: the line is among projects.
    pointer('pointermove', 300)
    expect(dropLine()).toBeNull()
    pointer('pointermove', 430)
    // Under the last project the line sits inside its edge, so the sidebar's own edge cannot cut it.
    expect(dropLine()?.style.top).toBe(`${12 * 30 + 28 - 2}px`)
    pointer('pointerup', 430)
    expect(projectIds()).toEqual(['project:b', 'project:a'])
    expect(useResearchSidebarTreeState.getState().order.projects).toEqual(['b', 'a'])
    expect(status()).toBe('Moved Atlas to position 2 of 2')
    // Atlas's rows are untouched.
    expect(projectRowIds('a')).toEqual(DEFAULT_ROWS)
  })

  it("does not start the row's own window drag while the grip is held, and gives it back", () => {
    render(<ResearchSidebarTree pinned={false} />)
    const row = item('Figures')
    expect(row.getAttribute('draggable')).toBe('true')
    press('space:a:figures', 284)
    expect(row.getAttribute('draggable')).toBe('false')
    pointer('pointerup', 284)
    expect(row.getAttribute('draggable')).toBe('true')
    press('space:a:figures', 284)
    pointer('pointermove', 340)
    pointer('pointerup', 340)
    expect(item('Figures').getAttribute('draggable')).toBe('true')
  })

  it('ignores a press that is not the primary button', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.pointerDown(gripOf('space:a:library'), { button: 2, clientX: 0, clientY: 344 })
    pointer('pointermove', 240)
    expect(dropLine()).toBeNull()
  })

  it('announces a drop in the live region', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const region = screen.getByRole('status')
    expect(region.getAttribute('aria-live')).toBe('polite')
    press('space:a:library', 344)
    pointer('pointermove', 100)
    pointer('pointerup', 100)
    expect(region.textContent).toBe('Moved Library to position 1 of 6')
  })

  it('drags the rows of a side, which has no project row', () => {
    render(<ResearchSidebarTree pinned />)
    // Rows: Chats(0), chat-1(1), chat-2(2), Experiments(3), then the spaces (4..7).
    press('space:a:library', 7 * 30 + 14)
    pointer('pointermove', 14)
    pointer('pointerup', 14)
    const first = screen.getAllByRole('treeitem')[0]
    expect(first.dataset.treeId).toBe('space:a:library')
  })
})

describe('sidebar order: kept across windows and restarts', () => {
  it('shows the saved order on first render, as after a restart', () => {
    useResearchSidebarTreeState.setState({
      order: {
        projects: ['b', 'a'],
        items: ['library', ...DEFAULT_RESEARCH_SIDEBAR_ORDER.items.filter((i) => i !== 'library')],
        hidden: ['figures']
      }
    })
    render(<ResearchSidebarTree pinned={false} />)
    expect(projectIds()).toEqual(['project:b', 'project:a'])
    expect(projectRowIds('a')).toEqual([
      'space:a:library',
      'chats:a',
      'experiments:a',
      'space:a:writing',
      'space:a:rebuttal'
    ])
  })

  it('reads a 1.4.2 saved order that still names Terminal without it, and no error', async () => {
    const { parseResearchSidebarTreeSaved } = await import('./research-sidebar-tree-state')
    const saved = parseResearchSidebarTreeSaved({
      version: 2,
      folds: { 'space:a:terminal': true },
      order: {
        projects: [],
        items: ['chat', 'terminal', 'experiments', 'writing', 'figures', 'rebuttal', 'library'],
        hidden: ['terminal']
      }
    })
    expect(saved).not.toBeNull()
    useResearchSidebarTreeState.setState(saved ?? {})
    render(<ResearchSidebarTree pinned={false} />)
    expect(projectRowIds('a')).toEqual(DEFAULT_ROWS)
    expect(useResearchSidebarTreeState.getState().order.hidden).toEqual([])
    expect(item('Library').getAttribute('title')).toMatch(/^Library \(.*6\)$/)
  })

  it('follows a move another window saved', async () => {
    const { RESEARCH_SIDEBAR_TREE_STORAGE_KEY } = await import('./research-sidebar-tree-state')
    render(<ResearchSidebarTree pinned={false} />)
    const saved = JSON.stringify({
      version: 2,
      folds: {},
      order: {
        projects: ['b', 'a'],
        items: moveResearchItem(DEFAULT_RESEARCH_SIDEBAR_ORDER, 'library', 'top')!.order.items,
        hidden: []
      }
    })
    localStorage.setItem(RESEARCH_SIDEBAR_TREE_STORAGE_KEY, saved)
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: RESEARCH_SIDEBAR_TREE_STORAGE_KEY, newValue: saved })
      )
    })
    expect(projectIds()).toEqual(['project:b', 'project:a'])
    expect(projectRowIds('a')[0]).toBe('space:a:library')
  })
})
