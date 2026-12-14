// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchHomeProject } from './research-home-projects'
import { testTab } from './research-sidebar-tree.fixtures'

const calls = vi.hoisted(
  (): {
    order: string[]
    state: { activeWorktreeId: string | null; activeView: string; inside: boolean }
    tabs: Record<string, unknown[]>
    terminals: Record<string, unknown[]>
    side: string | null
    web: boolean
    launch: ReturnType<typeof vi.fn>
  } => ({
    order: [],
    state: { activeWorktreeId: 'wt-a', activeView: 'research-hub', inside: true },
    tabs: {},
    terminals: {},
    side: null,
    web: false,
    launch: vi.fn()
  })
)

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      ...calls.state,
      unifiedTabsByWorktree: calls.tabs,
      tabsByWorktree: calls.terminals,
      setActiveView: (view: string) => calls.order.push(`active:${view}`)
    })
  }
}))
vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: (_state: unknown, id: string | null) =>
    id ? `host:${id}` : null
}))
vi.mock('@/lib/web-client-location', () => ({ isWebClientLocation: () => calls.web }))
vi.mock('@/app-shell/compact-drawer-store', () => ({
  useCompactDrawer: {
    getState: () => ({ setOpen: (open: boolean) => calls.order.push(`drawer:${open}`) })
  }
}))
vi.mock('@/phone-shell/phone-navigation-store', () => ({
  usePhoneNavigation: {
    getState: () => ({
      push: (screen: { kind: string; experiment: string }) =>
        calls.order.push(`phone:${screen.kind}:${screen.experiment}`)
    })
  }
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('./research-chat-launch', () => ({ launchResearchChat: calls.launch }))
vi.mock('./research-window-surface', () => ({ researchWindowSideId: () => calls.side }))
vi.mock('./research-navigation', () => ({
  selectResearchInsideProject: () => calls.state.inside,
  enterResearchWorkspace: (workspace: { id: string }) => {
    calls.order.push(`enter:${workspace.id}`)
    calls.state.activeWorktreeId = workspace.id
    calls.state.inside = true
  },
  openResearchView: (view: string) => calls.order.push(`view:${view}`),
  openResearchHome: (view?: string) => calls.order.push(`home:${view ?? 'terminal'}`)
}))
vi.mock('./research-home-projects', () => ({
  buildResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: null, workspace: null })
}))

import { toast } from 'sonner'
import { researchPanelDockLayout, useResearchPanelDock } from './research-panel-dock-store'
import { useResearchHubChat } from './research-hub-chat'
import {
  openResearchConversation,
  openResearchExperiment,
  openResearchExperimentChat,
  openResearchExperiments,
  openResearchProjectHub,
  openResearchSpace,
  openResearchTreeHome,
  openResearchWorkbenchAgent,
  openResearchWorkbenchTask,
  researchProjectWorkspace,
  researchSpacePanelRequests,
  researchSpaceWindowPage,
  startResearchHubChat
} from './research-sidebar-open'
import { EMPTY_RESEARCH_PANEL_DOCK } from './research-panel-dock-layout'

function project(key: string, workspaceIds: string[]): ResearchHomeProject {
  return {
    key,
    name: key,
    badgeColor: null,
    projectGroupId: null,
    lastVisitedAt: 0,
    workspaces: workspaceIds.map((id) => ({
      id,
      executionHostId: undefined,
      name: id,
      path: `/work/${id}`,
      branch: null,
      isMain: true,
      isFolder: false,
      repoId: id,
      lastVisitedAt: 0
    }))
  }
}

const PROJECT_A = project('project-a', ['wt-a', 'wt-a2'])
const PROJECT_B = project('project-b', ['wt-b'])

function kinds(projectKey: string): string[] {
  const layout = researchPanelDockLayout(projectKey)
  return layout.columns.flatMap((column) =>
    column.panelIds.map((id) => layout.panels[id]?.kind ?? '?')
  )
}

beforeEach(() => {
  localStorage.clear()
  useResearchPanelDock.setState({ layouts: {} })
  useResearchHubChat.setState({ sessions: {} })
  calls.order.length = 0
  calls.state.activeWorktreeId = 'wt-a'
  calls.state.activeView = 'research-hub'
  calls.state.inside = true
  calls.side = null
  calls.web = false
  calls.tabs = {}
  calls.terminals = {}
  calls.launch.mockReset()
})

describe('what a space asks the dock to show', () => {
  it('maps each space to its panel kind', () => {
    const empty = EMPTY_RESEARCH_PANEL_DOCK
    expect(researchSpacePanelRequests('writing', empty)).toEqual([{ kind: 'manuscript' }])
    expect(researchSpacePanelRequests('figures', empty)).toEqual([{ kind: 'figures' }])
    expect(researchSpacePanelRequests('rebuttal', empty)).toEqual([{ kind: 'rebuttal' }])
    expect(researchSpacePanelRequests('library', empty)).toEqual([{ kind: 'library' }])
  })

  it('opens Workbench as files and terminal, then only the terminal', () => {
    expect(researchSpacePanelRequests('workbench', EMPTY_RESEARCH_PANEL_DOCK)).toEqual([
      { kind: 'files' },
      { kind: 'terminal' }
    ])
    const withFiles = {
      ...EMPTY_RESEARCH_PANEL_DOCK,
      panels: { f: { id: 'f', kind: 'files' as const, target: null, revision: 0 } }
    }
    expect(researchSpacePanelRequests('workbench', withFiles)).toEqual([{ kind: 'terminal' }])
  })

  it('names the project window page each space pops out as', () => {
    expect(researchSpaceWindowPage('writing')).toBe('research-writing')
    expect(researchSpaceWindowPage('workbench')).toBe('research-chats')
  })
})

describe('opening a space', () => {
  it('opens its panel in the project the person is in, without switching', () => {
    openResearchSpace(PROJECT_A, 'writing')
    expect(kinds('project-a')).toEqual(['manuscript'])
    expect(calls.order).toEqual(['view:research-hub'])
  })

  it('focuses the panel that is already open instead of adding a second', () => {
    openResearchSpace(PROJECT_A, 'figures')
    openResearchSpace(PROJECT_A, 'library')
    openResearchSpace(PROJECT_A, 'figures')
    expect(kinds('project-a')).toEqual(['figures', 'library'])
    const layout = researchPanelDockLayout('project-a')
    expect(layout.panels[layout.columns[0].activeId].kind).toBe('figures')
  })

  it("opens another project's panel in that project's dock, then switches to its hub", () => {
    calls.state.activeView = 'research-writing'
    openResearchSpace(PROJECT_B, 'rebuttal')
    expect(kinds('project-b')).toEqual(['rebuttal'])
    expect(kinds('project-a')).toEqual([])
    expect(calls.order).toEqual(['enter:wt-b', 'view:research-hub'])
  })

  it('opens the workspace the project is showing, not its first', () => {
    calls.state.activeWorktreeId = 'wt-a2'
    openResearchSpace(PROJECT_A, 'library')
    expect(calls.order).toEqual(['view:research-hub'])
    expect(researchProjectWorkspace(PROJECT_A, 'wt-a2').id).toBe('wt-a2')
    expect(researchProjectWorkspace(PROJECT_A, null).id).toBe('wt-a')
  })

  it('leaves Home for the hub when no project is open', () => {
    calls.state.activeWorktreeId = null
    calls.state.inside = false
    openResearchSpace(PROJECT_A, 'writing')
    expect(calls.order).toEqual(['enter:wt-a', 'view:research-hub'])
  })

  it('opens Workbench as the files tab and terminal, terminal shown', () => {
    openResearchSpace(PROJECT_A, 'workbench')
    expect(kinds('project-a')).toEqual(['files', 'terminal'])
    const layout = researchPanelDockLayout('project-a')
    expect(layout.panels[layout.columns[0].activeId].kind).toBe('terminal')
    openResearchSpace(PROJECT_A, 'workbench')
    expect(kinds('project-a')).toEqual(['files', 'terminal'])
  })

  it('opens a browser or phone the page of every space, since it has no dock', () => {
    calls.web = true
    openResearchSpace(PROJECT_A, 'writing')
    openResearchSpace(PROJECT_A, 'rebuttal')
    openResearchSpace(PROJECT_A, 'workbench')
    expect(kinds('project-a')).toEqual([])
    expect(calls.order).toEqual([
      'view:research-writing',
      'view:research-rebuttal',
      'view:terminal'
    ])
  })

  it("opens an Experiment of a browser's catalog on the phone's own screen", () => {
    calls.web = true
    openResearchExperiment(PROJECT_A, { id: 'baseline', name: 'Baseline', workspaceId: 'wt-a' })
    expect(kinds('project-a')).toEqual([])
    expect(calls.order).toEqual(['drawer:false', 'active:terminal', 'phone:experiment:baseline'])
  })

  it("opens a side's Workbench as its own chats, since a side has no terminals", () => {
    calls.side = 'side-1'
    openResearchSpace(PROJECT_A, 'workbench')
    expect(kinds('project-a')).toEqual([])
    expect(calls.order).toEqual(['view:terminal'])
  })

  it('opens Experiments as the Runs panel and one Experiment as its notebook', () => {
    openResearchExperiments(PROJECT_A)
    expect(kinds('project-a')).toEqual(['runs'])
    openResearchExperiment(PROJECT_A, { id: 'exp-1', name: 'Baseline', workspaceId: 'wt-a2' })
    const layout = researchPanelDockLayout('project-a')
    expect(Object.values(layout.panels).find((panel) => panel.kind === 'experiment')).toMatchObject(
      {
        target: 'exp-1'
      }
    )
    expect(calls.order.at(-2)).toBe('enter:wt-a2')
  })
})

describe('opening a chat', () => {
  const tab = testTab('1', 'Chat')

  it("shows the chat in its project's hub", () => {
    openResearchConversation(PROJECT_B, tab)
    expect(useResearchHubChat.getState().sessions).toEqual({
      [JSON.stringify(['host:wt-b', 'wt-b'])]: 'session-1'
    })
    expect(calls.order).toEqual(['enter:wt-b', 'view:research-hub'])
  })

  it('starts a new chat in the project and shows it', async () => {
    calls.launch.mockResolvedValue({ sessionId: 'fresh' })
    await startResearchHubChat(PROJECT_B, 'claude')
    expect(calls.launch).toHaveBeenCalledWith({
      hostId: 'host:wt-b',
      workspaceId: 'wt-b',
      agent: 'claude',
      activate: false
    })
    expect(Object.values(useResearchHubChat.getState().sessions)).toEqual(['fresh'])
    expect(calls.order).toEqual(['enter:wt-b', 'view:research-hub'])
  })

  it('says so when the chat cannot start, and stays where it is', async () => {
    calls.launch.mockResolvedValue({ error: 'No agent is signed in.' })
    await startResearchHubChat(PROJECT_B, 'claude')
    expect(toast.error).toHaveBeenCalledWith('No agent is signed in.')
    expect(calls.order).toEqual([])
  })
})

describe('Home and the hub', () => {
  it('goes Home, Deadlines or Compute from the tree', () => {
    openResearchTreeHome('home')
    openResearchTreeHome('planning')
    openResearchTreeHome('compute')
    expect(calls.order).toEqual([
      'home:terminal',
      'home:research-deadlines',
      'home:research-compute'
    ])
  })

  it('shows the hub of the project already open without switching', () => {
    openResearchProjectHub({ id: 'wt-a', executionHostId: undefined })
    expect(calls.order).toEqual(['view:research-hub'])
  })
})

describe('opening an Experiment chat', () => {
  it("shows the notebook in the dock and the chat in the hub, in the Experiment's workspace", () => {
    openResearchExperimentChat(
      PROJECT_A,
      { id: 'exp-1', workspaceId: 'wt-a2' },
      testTab('7', 'Plan the sweep')
    )
    expect(kinds('project-a')).toEqual(['experiment'])
    expect(researchPanelDockLayout('project-a').panels).toMatchObject({
      [Object.keys(researchPanelDockLayout('project-a').panels)[0]]: { target: 'exp-1' }
    })
    expect(useResearchHubChat.getState().sessions).toEqual({
      [JSON.stringify(['host:wt-a2', 'wt-a2'])]: 'session-7'
    })
    expect(calls.order).toEqual(['enter:wt-a2', 'view:research-hub'])
  })
})

describe('opening a Workbench agent', () => {
  it('gives the agent its own Terminal panel, pointed at its terminal', () => {
    openResearchWorkbenchAgent(PROJECT_A, { terminalId: 'term-1', workspaceId: 'wt-a' })
    openResearchWorkbenchAgent(PROJECT_A, { terminalId: 'term-2', workspaceId: 'wt-a' })
    openResearchWorkbenchAgent(PROJECT_A, { terminalId: 'term-1', workspaceId: 'wt-a' })
    const layout = researchPanelDockLayout('project-a')
    expect(Object.values(layout.panels).map((panel) => [panel.kind, panel.target])).toEqual([
      ['terminal', 'term-1'],
      ['terminal', 'term-2']
    ])
    expect(layout.panels[layout.columns[0].activeId].target).toBe('term-1')
    expect(calls.order).toEqual(['view:research-hub', 'view:research-hub', 'view:research-hub'])
  })

  it('switches to the workspace the agent runs in first', () => {
    openResearchWorkbenchAgent(PROJECT_A, { terminalId: 'term-9', workspaceId: 'wt-a2' })
    expect(calls.order).toEqual(['enter:wt-a2', 'view:research-hub'])
  })
})

describe('opening a delegated task', () => {
  const terminal = { id: 'term-3', worktreeId: 'wt-a' }

  it('opens a terminal task as its Terminal panel', () => {
    calls.tabs = {
      'wt-a': [{ ...testTab('3', 'Sweep'), contentType: 'terminal', entityId: 'term-3' }]
    }
    calls.terminals = { 'wt-a': [terminal] }
    openResearchWorkbenchTask(PROJECT_A, { tabId: '3', workspaceId: 'wt-a' })
    const layout = researchPanelDockLayout('project-a')
    expect(Object.values(layout.panels).map((panel) => [panel.kind, panel.target])).toEqual([
      ['terminal', 'term-3']
    ])
  })

  it('shows a chat task in the hub, and has nowhere to go for a tab no host lists', () => {
    calls.tabs = { 'wt-a': [testTab('4', 'Chat task')] }
    openResearchWorkbenchTask(PROJECT_A, { tabId: '4', workspaceId: 'wt-a' })
    expect(useResearchHubChat.getState().sessions).toEqual({
      [JSON.stringify(['host:wt-a', 'wt-a'])]: 'session-4'
    })
    calls.order.length = 0
    openResearchWorkbenchTask(PROJECT_A, { tabId: 'unlisted', workspaceId: 'wt-a' })
    openResearchWorkbenchTask(PROJECT_A, { tabId: null, workspaceId: 'wt-a' })
    expect(calls.order).toEqual([])
  })
})
