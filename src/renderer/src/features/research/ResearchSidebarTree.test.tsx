// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'
import type { ResearchHomeProject } from './research-home-projects'
import type { ResearchTreeExperiment, ResearchTreeWorkbench } from './research-sidebar-tree'

/** A typed null for the hoisted state below, which tests fill in. */
function nothing<T>(): T | null {
  return null
}

const shared = vi.hoisted(() => ({
  manage: {
    toggleArchiveResearchExperiment: vi.fn(),
    renameResearchExperiment: vi.fn(),
    openResearchExperimentInNewWindow: vi.fn(),
    findResearchExperimentRecord: vi.fn((id: string) => ({ id, name: id })),
    deleteExperiment: vi.fn()
  },
  dismiss: vi.fn(),
  experiments: nothing<ResearchTreeExperiment[]>(),
  workbench: nothing<ResearchTreeWorkbench>(),
  open: {
    openResearchSpace: vi.fn(),
    openResearchExperiments: vi.fn(),
    openResearchExperiment: vi.fn(),
    openResearchExperimentChat: vi.fn(),
    openResearchWorkbenchAgent: vi.fn(),
    openResearchWorkbenchTask: vi.fn(),
    openResearchConversation: vi.fn(),
    openResearchProjectHub: vi.fn(),
    openResearchTreeHome: vi.fn(),
    startResearchHubChat: vi.fn()
  },
  view: 'research-hub'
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
  useResearchPanelDockLayout: () => ({
    panels: {},
    columns: [],
    focusedColumnId: null,
    width: null
  }),
  followResearchPanelDockFromOtherWindows: () => undefined
}))
vi.mock('./research-records-store', () => ({ useResearchRecords: () => null }))
vi.mock('./research-experiment-manage', () => ({
  toggleArchiveResearchExperiment: shared.manage.toggleArchiveResearchExperiment,
  renameResearchExperiment: shared.manage.renameResearchExperiment,
  openResearchExperimentInNewWindow: shared.manage.openResearchExperimentInNewWindow,
  findResearchExperimentRecord: shared.manage.findResearchExperimentRecord
}))
vi.mock('./research-experiment-delete', () => ({
  useDeleteResearchExperiment: () => shared.manage.deleteExperiment
}))
vi.mock('./research-delegation-dismissals', () => ({
  dismissResearchDelegations: shared.dismiss
}))
vi.mock('./research-page-window-open', () => ({
  canOpenResearchPageWindows: () => true,
  openResearchPageInNewWindow: vi.fn(),
  researchPageDragProps: () => ({}),
  researchProjectDragProps: () => ({})
}))
vi.mock('./use-research-experiment-sync', () => ({ useResearchExperimentSync: () => null }))
vi.mock('./research-experiment-create', () => ({ createResearchExperiment: vi.fn() }))
vi.mock('./research-workspace-context', () => ({ selectResearchWorkspaceContext: () => ({}) }))
vi.mock('./research-conversation-link', () => ({ linkResearchConversation: vi.fn() }))
vi.mock('./research-host-label', () => ({ useRemoteHostLabel: () => null }))
vi.mock('./research-deadline-nav-badge', () => ({ ResearchDeadlineNavBadge: () => null }))
vi.mock('./ResearchOptionsMenu', () => ({ ResearchOptionsMenu: () => null }))
vi.mock('./ResearchPageWindowMenu', () => ({
  ResearchPageWindowMenu: ({ children }: { children: React.ReactNode }) => children
}))
vi.mock('./ResearchProjectRowMenu', () => ({
  ResearchProjectRowMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))
vi.mock('./ResearchProjectSwitcher', () => ({
  ResearchProjectSwitcher: ({ children }: { children: React.ReactNode }) => children
}))
vi.mock('./ResearchAgentPicker', () => ({ ResearchAgentPickerMenuItems: () => null }))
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
  const fixtures = await import('./research-sidebar-tree.fixtures')
  const experimentFilterModule = await import('./research-sidebar-experiment-filter')
  return {
    useResearchSidebarTreeRows: (options: { withHome: boolean; pinned: boolean }) => {
      const overrides = state.useResearchSidebarTreeState((value) => value.overrides)
      const filters = experimentFilterModule.useResearchExperimentQueries(
        (value) => value.byProject
      )
      return {
        rows: tree.buildResearchTreeRows({
          projects: fixtures.PROJECTS,
          activeProjectKey: 'a',
          pinnedProjectKey: options.pinned ? 'a' : null,
          withHome: options.withHome,
          canCreateExperiments: true,
          overrides,
          conversations: (entry) => (entry.key === 'a' ? fixtures.CHATS : []),
          experiments: (entry) =>
            entry.key === 'a' ? (shared.experiments ?? fixtures.EXPERIMENTS) : [],
          experimentFilter: (entry) =>
            experimentFilterModule.researchExperimentFilter(overrides, filters, entry.key),
          ...(shared.workbench ? { workbench: () => shared.workbench! } : {})
        }),
        projects: fixtures.PROJECTS,
        activeProject: fixtures.PROJECTS[0],
        activeWorkspaceId: 'wt-a',
        hubSessionId: 'session-chat-2'
      }
    }
  }
})

import { ResearchSidebarTree } from './ResearchSidebarTree'
import { CHATS, EXPERIMENTS, PROJECTS, testTab } from './research-sidebar-tree.fixtures'
import { useResearchExperimentQueries } from './research-sidebar-experiment-filter'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'

beforeEach(() => {
  localStorage.clear()
  useResearchSidebarTreeState.setState({ overrides: {} })
  useResearchExperimentQueries.setState({ byProject: {} })
  shared.view = 'research-hub'
  shared.experiments = null
  shared.workbench = null
  for (const mock of Object.values(shared.open)) {
    mock.mockReset()
  }
  for (const mock of Object.values(shared.manage)) {
    if ('mockClear' in mock) {
      mock.mockClear()
    }
  }
  shared.dismiss.mockReset()
})
afterEach(cleanup)

function item(name: string): HTMLElement {
  return screen.getByRole('treeitem', { name })
}

describe('research sidebar tree', () => {
  it('is an ARIA tree of projects with levels, folds and the current row', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const tree = screen.getByRole('tree', { name: 'Projects' })
    expect(within(tree).getAllByRole('treeitem').length).toBeGreaterThan(10)
    expect(item('Home').getAttribute('aria-level')).toBe('1')
    expect(item('Home').getAttribute('aria-expanded')).toBeNull()
    expect(item('Atlas, 1 running').getAttribute('aria-expanded')).toBe('true')
    expect(item('Atlas, 1 running').getAttribute('aria-level')).toBe('1')
    expect(item('Borealis, 2 need you').getAttribute('aria-expanded')).toBe('false')
    expect(item('Chats').getAttribute('aria-level')).toBe('2')
    expect(item('Chat two').getAttribute('aria-level')).toBe('3')
    expect(item('Chat two').getAttribute('aria-current')).toBe('true')
    expect(item('Chat one').getAttribute('aria-current')).toBeNull()
    expect(item('Writing').getAttribute('aria-posinset')).not.toBeNull()
  })

  it('keeps one tab stop, on the open project', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const stops = screen.getAllByRole('treeitem').filter((entry) => entry.tabIndex === 0)
    expect(stops.map((entry) => entry.dataset.treeId)).toEqual(['project:a'])
  })

  it('opens a space in the hub panel dock with a click or Enter', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.click(item('Writing'))
    expect(shared.open.openResearchSpace).toHaveBeenLastCalledWith(PROJECTS[0], 'writing')
    item('Library').focus()
    fireEvent.keyDown(item('Library'), { key: 'Enter' })
    expect(shared.open.openResearchSpace).toHaveBeenLastCalledWith(PROJECTS[0], 'library')
    fireEvent.click(item('Experiments'))
    expect(shared.open.openResearchExperiments).toHaveBeenCalledWith(PROJECTS[0])
  })

  it('opens a chat in the hub and Home pages from the top rows', () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Chat one' }))
    expect(shared.open.openResearchConversation).toHaveBeenCalledWith(PROJECTS[0], CHATS[0].tab)
    fireEvent.click(item('Compute'))
    expect(shared.open.openResearchTreeHome).toHaveBeenLastCalledWith('compute')
    fireEvent.click(item('Deadlines'))
    expect(shared.open.openResearchTreeHome).toHaveBeenLastCalledWith('planning')
  })

  it("switches project and opens its hub when another project's row is picked", () => {
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.click(item('Borealis, 2 need you'))
    expect(shared.open.openResearchProjectHub).toHaveBeenCalledWith(PROJECTS[1].workspaces[0])
    expect(useResearchSidebarTreeState.getState().overrides['project:b']).toBe(true)
  })

  it('folds with the chevron without opening anything', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const atlas = item('Atlas, 1 running')
    fireEvent.click(within(atlas).getByRole('button', { name: 'Collapse' }))
    expect(useResearchSidebarTreeState.getState().overrides['project:a']).toBe(false)
    expect(shared.open.openResearchProjectHub).not.toHaveBeenCalled()
  })

  it('moves with Up and Down, folds with Left and opens with Right', () => {
    render(<ResearchSidebarTree pinned={false} />)
    item('Home').focus()
    fireEvent.keyDown(item('Home'), { key: 'ArrowDown' })
    expect(document.activeElement).toBe(item('Deadlines'))
    fireEvent.keyDown(item('Deadlines'), { key: 'ArrowUp' })
    expect(document.activeElement).toBe(item('Home'))

    const atlas = item('Atlas, 1 running')
    atlas.focus()
    fireEvent.keyDown(atlas, { key: 'ArrowLeft' })
    expect(useResearchSidebarTreeState.getState().overrides['project:a']).toBe(false)
    expect(screen.queryByRole('treeitem', { name: 'Chats' })).toBeNull()
    fireEvent.keyDown(item('Atlas, 1 running'), { key: 'ArrowRight' })
    expect(screen.getByRole('treeitem', { name: 'Chats' })).toBeTruthy()
    fireEvent.keyDown(item('Atlas, 1 running'), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(item('Chats'))
    fireEvent.keyDown(item('Chats'), { key: 'ArrowLeft' })
    expect(useResearchSidebarTreeState.getState().overrides['chats:a']).toBe(false)
  })

  it('goes from a child to its parent with Left', () => {
    render(<ResearchSidebarTree pinned={false} />)
    item('Figures').focus()
    fireEvent.keyDown(item('Figures'), { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(item('Atlas, 1 running'))
  })

  it('ignores keys that come from a button inside a row', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const chat = screen.getByRole('button', { name: 'Chat one' })
    fireEvent.keyDown(chat, { key: 'Enter' })
    expect(shared.open.openResearchConversation).not.toHaveBeenCalled()
  })

  it('shows the project a side is pinned to, with no Home and no project row', () => {
    render(<ResearchSidebarTree pinned />)
    expect(screen.queryByRole('treeitem', { name: 'Home' })).toBeNull()
    expect(screen.getByRole('treeitem', { name: 'Chats' }).getAttribute('aria-level')).toBe('1')
  })

  it('lists the Experiments of an open Experiments row with their Run counts', () => {
    useResearchSidebarTreeState.setState({ overrides: { 'experiments:a': true } })
    render(<ResearchSidebarTree pinned={false} />)
    const experiment = screen.getByRole('treeitem', { name: 'baseline, Running, Runs: 4' })
    expect(experiment.getAttribute('aria-level')).toBe('3')
    fireEvent.click(experiment)
    expect(shared.open.openResearchExperiment).toHaveBeenCalledWith(PROJECTS[0], EXPERIMENTS[0])
  })
})

function managed(
  id: string,
  overrides: Partial<ResearchTreeExperiment> = {}
): ResearchTreeExperiment {
  return {
    id,
    name: id,
    runs: 1,
    running: false,
    workspaceId: 'wt-a',
    hostId: 'local',
    manageable: true,
    ...overrides
  }
}

const OPEN_EXPERIMENTS = { 'experiments:a': true }

describe('research sidebar tree Experiment rows', () => {
  beforeEach(() => {
    useResearchSidebarTreeState.setState({ overrides: OPEN_EXPERIMENTS })
  })

  it('shows the dot a state earns, and the needs-you count in place of the Runs', () => {
    shared.experiments = [
      managed('sweep', { status: { state: 'needs-you', needsYou: 2 }, runs: 5 }),
      managed('broken', { status: { state: 'failed', needsYou: 1 } }),
      managed('quiet', { status: { state: null, needsYou: 0 } }),
      managed('live', { running: true, runs: 3 })
    ]
    render(<ResearchSidebarTree pinned={false} />)
    const needsYou = item('sweep, 2 need you, Runs: 5')
    expect(within(needsYou).getByRole('img', { name: '2 need you' })).toBeTruthy()
    expect(within(needsYou).getByText('2')).toBeTruthy()
    expect(
      within(item('broken, Failed run, Runs: 1')).getByRole('img', { name: 'Failed run' })
    ).toBeTruthy()
    expect(within(item('quiet, Runs: 1')).queryByRole('img')).toBeNull()
    expect(
      within(item('live, Running, Runs: 3')).getByRole('img', { name: 'Running' })
    ).toBeTruthy()
    expect(within(item('live, Running, Runs: 3')).getByLabelText('Runs: 3').textContent).toBe('3')
  })

  it('opens a menu of Experiment actions on right-click, with Delete last', () => {
    shared.experiments = [managed('baseline')]
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('baseline, Runs: 1'), { button: 2, clientX: 20, clientY: 40 })
    const names = screen.getAllByRole('menuitem').map((entry) => entry.textContent)
    expect(names).toEqual(['Rename', 'Archive', 'Open in new window', 'Delete…'])
  })

  it('archives, unarchives, opens in a window and deletes through the shared actions', () => {
    shared.experiments = [managed('baseline'), managed('old', { archived: true })]
    useResearchSidebarTreeState.setState({ overrides: { ...OPEN_EXPERIMENTS, 'archived:a': true } })
    render(<ResearchSidebarTree pinned={false} />)

    fireEvent.contextMenu(item('baseline, Runs: 1'), { button: 2, clientX: 20, clientY: 40 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }))
    expect(shared.manage.toggleArchiveResearchExperiment).toHaveBeenCalledWith({
      id: 'baseline',
      name: 'baseline',
      archived: false
    })

    fireEvent.contextMenu(item('old, Archived, Runs: 1'), { button: 2, clientX: 20, clientY: 40 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unarchive' }))
    expect(shared.manage.toggleArchiveResearchExperiment).toHaveBeenLastCalledWith({
      id: 'old',
      name: 'old',
      archived: true
    })

    fireEvent.contextMenu(item('baseline, Runs: 1'), { button: 2, clientX: 20, clientY: 40 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open in new window' }))
    expect(shared.manage.openResearchExperimentInNewWindow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'baseline', workspaceId: 'wt-a', hostId: 'local' })
    )

    fireEvent.contextMenu(item('baseline, Runs: 1'), { button: 2, clientX: 20, clientY: 40 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete…' }))
    expect(shared.manage.deleteExperiment).toHaveBeenCalledWith({
      id: 'baseline',
      name: 'baseline'
    })
  })

  it('renames in the row: Enter saves the new name, Esc leaves it alone', () => {
    shared.experiments = [managed('baseline')]
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('baseline, Runs: 1'), { button: 2, clientX: 20, clientY: 40 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }))
    const field = screen.getByRole('textbox', { name: 'Rename baseline' })
    fireEvent.change(field, { target: { value: 'baseline v2' } })
    fireEvent.submit(field.closest('form')!)
    expect(shared.manage.renameResearchExperiment).toHaveBeenCalledWith('baseline', 'baseline v2')
    expect(screen.queryByRole('textbox', { name: 'Rename baseline' })).toBeNull()

    shared.manage.renameResearchExperiment.mockClear()
    item('baseline, Runs: 1').focus()
    fireEvent.keyDown(item('baseline, Runs: 1'), { key: 'F2' })
    const again = screen.getByRole('textbox', { name: 'Rename baseline' })
    fireEvent.keyDown(again, { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: 'Rename baseline' })).toBeNull()
    expect(shared.manage.renameResearchExperiment).not.toHaveBeenCalled()
  })

  it('opens the same menu from the keyboard with the Menu key or Shift+F10', () => {
    shared.experiments = [managed('baseline')]
    render(<ResearchSidebarTree pinned={false} />)
    item('baseline, Runs: 1').focus()
    fireEvent.keyDown(item('baseline, Runs: 1'), { key: 'ContextMenu' })
    expect(screen.getAllByRole('menuitem').map((entry) => entry.textContent)).toContain('Rename')
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.keyDown(item('baseline, Runs: 1'), { key: 'F10', shiftKey: true })
    expect(screen.getAllByRole('menuitem').map((entry) => entry.textContent)).toContain('Archive')
  })

  it('offers no menu for an Experiment a browser lists from its host', () => {
    shared.experiments = [managed('hosted', { manageable: false })]
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.contextMenu(item('hosted, Runs: 1'), { button: 2, clientX: 20, clientY: 40 })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Actions for hosted' })).toBeNull()
  })

  it('has a "Show archived" choice in the Experiments menu once something is archived', () => {
    shared.experiments = [managed('baseline'), managed('old', { archived: true })]
    render(<ResearchSidebarTree pinned={false} />)
    expect(screen.queryByRole('treeitem', { name: /^old/ })).toBeNull()
    fireEvent.contextMenu(item('Experiments'), { button: 2, clientX: 20, clientY: 40 })
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Show archived/ }))
    expect(useResearchSidebarTreeState.getState().overrides['archived:a']).toBe(true)
    expect(item('old, Archived, Runs: 1')).toBeTruthy()
  })

  it('keeps one tab stop with the new rows, and the Experiments menu button out of the order', () => {
    shared.experiments = [managed('baseline'), managed('old', { archived: true })]
    render(<ResearchSidebarTree pinned={false} />)
    const stops = screen.getAllByRole('treeitem').filter((entry) => entry.tabIndex === 0)
    expect(stops.map((entry) => entry.dataset.treeId)).toEqual(['project:a'])
    for (const button of screen.getAllByRole('button', {
      name: /^(Actions for|Experiment options)/
    })) {
      expect(button.tabIndex).toBe(-1)
    }
  })
})

describe('research sidebar tree Experiment search', () => {
  const many = Array.from({ length: 10 }, (_, index) => managed(`run-${index}`))

  beforeEach(() => {
    useResearchSidebarTreeState.setState({ overrides: OPEN_EXPERIMENTS })
    shared.experiments = many
  })

  it('appears for a long list and filters the rows as the person types', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const field = screen.getByRole('searchbox', { name: 'Find experiments' })
    expect(item('Find experiments').getAttribute('aria-level')).toBe('3')
    fireEvent.change(field, { target: { value: 'run-7' } })
    expect(screen.getByRole('treeitem', { name: 'run-7, Runs: 1' })).toBeTruthy()
    expect(screen.queryByRole('treeitem', { name: 'run-1, Runs: 1' })).toBeNull()
    expect(screen.getByLabelText('1 of 10').textContent).toBe('1/10')
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(field).toHaveProperty('value', '')
    expect(screen.getByRole('treeitem', { name: 'run-1, Runs: 1' })).toBeTruthy()
  })

  it('does not appear for a short list', () => {
    shared.experiments = many.slice(0, 5)
    render(<ResearchSidebarTree pinned={false} />)
    expect(screen.queryByRole('searchbox')).toBeNull()
  })

  it('keeps its own keys, and hands Up and Down to the rows around it', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const field = screen.getByRole('searchbox', { name: 'Find experiments' })
    field.focus()
    fireEvent.keyDown(field, { key: 'ArrowLeft' })
    fireEvent.keyDown(field, { key: 'Home' })
    fireEvent.keyDown(field, { key: ' ' })
    expect(useResearchSidebarTreeState.getState().overrides['experiments:a']).toBe(true)
    fireEvent.keyDown(field, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(item('run-0, Runs: 1'))
    field.focus()
    fireEvent.keyDown(field, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(item('New experiment'))
  })

  it('moves the caret into the field on Enter', () => {
    render(<ResearchSidebarTree pinned={false} />)
    const row = item('Find experiments')
    row.focus()
    fireEvent.keyDown(row, { key: 'Enter' })
    expect(document.activeElement).toBe(screen.getByRole('searchbox'))
  })
})

describe('research sidebar tree Experiment chats', () => {
  it('opens an Experiment to its chats, and a chat opens beside its notebook', () => {
    shared.experiments = [
      managed('baseline', { chats: [testTab('t1', 'Plan the sweep'), testTab('t2', 'Debug loss')] })
    ]
    useResearchSidebarTreeState.setState({ overrides: OPEN_EXPERIMENTS })
    render(<ResearchSidebarTree pinned={false} />)
    expect(screen.queryByRole('button', { name: 'Plan the sweep' })).toBeNull()
    fireEvent.click(within(item('baseline, Runs: 1')).getByRole('button', { name: 'Expand' }))
    expect(useResearchSidebarTreeState.getState().overrides['experiment:a:baseline']).toBe(true)
    const chat = item('Plan the sweep')
    expect(chat.getAttribute('aria-level')).toBe('4')
    fireEvent.click(within(chat).getByRole('button', { name: 'Plan the sweep' }))
    expect(shared.open.openResearchExperimentChat).toHaveBeenCalledWith(
      PROJECTS[0],
      expect.objectContaining({ id: 'baseline' }),
      expect.objectContaining({ id: 't1' })
    )
  })

  it('opens the notebook of an Experiment with no chats with a click', () => {
    shared.experiments = [managed('baseline')]
    useResearchSidebarTreeState.setState({ overrides: OPEN_EXPERIMENTS })
    render(<ResearchSidebarTree pinned={false} />)
    expect(within(item('baseline, Runs: 1')).queryByRole('button', { name: 'Expand' })).toBeNull()
  })
})

describe('research sidebar tree Workbench agents', () => {
  const agents: ResearchTreeWorkbench = {
    groups: [
      {
        workspaceId: 'wt-a',
        hostId: 'local',
        name: 'Atlas',
        branch: 'main',
        agents: [
          {
            id: 'tab-1',
            terminalId: 'term-1',
            label: 'Sweep babysitter',
            workspaceId: 'wt-a',
            hostId: 'local'
          }
        ]
      }
    ],
    tasks: [
      {
        id: 'd1',
        task: 'Rerun the sweep',
        phase: 'attention',
        detail: 'Agent needs input',
        sourceWorkspaceId: 'wt-a',
        workspaceId: 'wt-a',
        hostId: 'local',
        tabId: 'tab-d'
      }
    ]
  }

  it('is folded until opened, then lists agents and tasks', () => {
    shared.workbench = agents
    render(<ResearchSidebarTree pinned={false} />)
    expect(item('Workbench').getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('treeitem', { name: 'Sweep babysitter' })).toBeNull()
    fireEvent.click(within(item('Workbench')).getByRole('button', { name: 'Expand' }))
    expect(useResearchSidebarTreeState.getState().overrides['space:a:workbench']).toBe(true)
    expect(shared.open.openResearchSpace).not.toHaveBeenCalled()
  })

  it("focuses the agent's terminal panel with a click or Enter", () => {
    shared.workbench = agents
    useResearchSidebarTreeState.setState({ overrides: { 'space:a:workbench': true } })
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.click(item('Sweep babysitter'))
    expect(shared.open.openResearchWorkbenchAgent).toHaveBeenCalledWith(
      PROJECTS[0],
      expect.objectContaining({ terminalId: 'term-1' })
    )
    item('Rerun the sweep, Needs input').focus()
    fireEvent.keyDown(item('Rerun the sweep, Needs input'), { key: 'Enter' })
    expect(shared.open.openResearchWorkbenchTask).toHaveBeenCalledWith(
      PROJECTS[0],
      expect.objectContaining({ id: 'd1', tabId: 'tab-d' })
    )
  })

  it('lets a task that waits on the person be dismissed without opening it', () => {
    shared.workbench = agents
    useResearchSidebarTreeState.setState({ overrides: { 'space:a:workbench': true } })
    render(<ResearchSidebarTree pinned={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Rerun the sweep' }))
    expect(shared.dismiss).toHaveBeenCalledWith(['d1'])
    expect(shared.open.openResearchWorkbenchTask).not.toHaveBeenCalled()
  })

  it('says so when nothing is running, and the note opens nothing', () => {
    shared.workbench = { groups: [], tasks: [] }
    useResearchSidebarTreeState.setState({ overrides: { 'space:a:workbench': true } })
    render(<ResearchSidebarTree pinned={false} />)
    const note = item('No agents running')
    fireEvent.click(note)
    fireEvent.keyDown(note, { key: 'Enter' })
    expect(shared.open.openResearchWorkbenchAgent).not.toHaveBeenCalled()
  })

  it('walks Workbench with Right and Left like any group', () => {
    shared.workbench = agents
    render(<ResearchSidebarTree pinned={false} />)
    item('Workbench').focus()
    fireEvent.keyDown(item('Workbench'), { key: 'ArrowRight' })
    expect(useResearchSidebarTreeState.getState().overrides['space:a:workbench']).toBe(true)
    fireEvent.keyDown(item('Workbench'), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(item('Sweep babysitter'))
    fireEvent.keyDown(item('Sweep babysitter'), { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(item('Workbench'))
  })
})

describe('research sidebar tree shortcut hints', () => {
  it("names the number key on the open project's Chat, Experiments and space rows", () => {
    render(<ResearchSidebarTree pinned={false} />)
    expect(item('Chats').title).toMatch(/^Chats \(.*1\)$/)
    expect(item('Experiments').title).toMatch(/^Experiments \(.*2\)$/)
    expect(item('Writing').title).toMatch(/^Writing \(.*3\)$/)
    expect(item('Workbench').title).toMatch(/^Workbench \(.*7\)$/)
  })
})
