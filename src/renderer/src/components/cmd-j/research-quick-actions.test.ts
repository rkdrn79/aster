import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchHomeProject } from '@/features/research/research-home-projects'
import type { CmdJQuickActionContext } from './quick-action-context'

const calls = vi.hoisted(() => ({
  openPage: vi.fn(),
  openExperiment: vi.fn(),
  openView: vi.fn(),
  openHome: vi.fn(),
  enter: vi.fn(),
  fromStore: vi.fn()
}))

vi.mock('@/store', () => ({
  useAppStore: Object.assign(() => undefined, { getState: () => ({}) })
}))
vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: () => 'local'
}))
vi.mock('@/features/research/research-navigation', () => ({
  enterResearchWorkspace: calls.enter,
  openResearchHome: calls.openHome,
  openResearchView: calls.openView,
  selectResearchInsideProject: () => true
}))
vi.mock('@/features/research/research-home-projects', () => ({
  useResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: null, workspace: null })
}))
vi.mock('@/features/research/research-page-shortcuts', () => ({
  openResearchProjectFromStore: calls.fromStore,
  openResearchProjectPage: calls.openPage
}))
vi.mock('@/features/research/research-sidebar-open', () => ({
  openResearchExperiment: calls.openExperiment
}))
vi.mock('@/features/research/research-records-store', () => ({ useResearchRecords: () => null }))

import { buildResearchQuickActions } from './research-quick-actions'

const PROJECT: ResearchHomeProject = {
  key: 'a',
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

const CONTEXT: CmdJQuickActionContext = {
  activeView: 'research-hub',
  activeWorktreeId: 'wt-a',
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

function actions(activeProject: ResearchHomeProject | null = PROJECT) {
  return buildResearchQuickActions({
    projects: [],
    experiments: [{ id: 'e1', name: 'baseline', workspaceId: 'wt-a' }],
    insideProject: true,
    activeProject
  })
}

async function run(id: string, activeProject: ResearchHomeProject | null = PROJECT) {
  await actions(activeProject)
    .find((action) => action.id === `research:${id}`)
    ?.run(CONTEXT)
}

beforeEach(() => {
  for (const mock of Object.values(calls)) {
    mock.mockReset()
  }
})

const OTHER: ResearchHomeProject = {
  ...PROJECT,
  key: 'b',
  name: 'Beacon',
  workspaces: [{ ...PROJECT.workspaces[0], id: 'wt-b', repoId: 'b', branch: 'dev' }]
}

function listedIds(listKind: 'research-project' | 'research-page', insideProject: boolean) {
  return buildResearchQuickActions({
    projects: [PROJECT, OTHER],
    experiments: [],
    insideProject,
    activeProject: insideProject ? PROJECT : null
  })
    .filter((action) => action.listKind === listKind)
    .map((action) => ({
      id: action.id.replace('research:', ''),
      title: action.title,
      tail: action.tail
    }))
}

describe('Cmd+J destinations that head the empty palette', () => {
  it('lists every project, the open one marked Current and the others by branch', () => {
    expect(listedIds('research-project', true)).toEqual([
      { id: 'project:a', title: 'Atlas', tail: 'Current' },
      { id: 'project:b', title: 'Beacon', tail: 'dev' }
    ])
  })

  it('lists the open project’s pages under the names the sidebar uses', () => {
    expect(listedIds('research-page', true).map((page) => page.title)).toEqual([
      'Chats',
      'Experiments',
      'Writing',
      'Figures',
      'Rebuttal',
      'Library',
      'Terminal'
    ])
  })

  it('lists the home pages instead on the home screen, with nothing marked Current', () => {
    expect(listedIds('research-page', false).map((page) => page.title)).toEqual([
      'Home',
      'Deadlines',
      'Compute'
    ])
    expect(listedIds('research-project', false).map((project) => project.tail)).toEqual([
      'main',
      'dev'
    ])
  })

  it('leaves Experiments and settings to typed searches', () => {
    const listed = buildResearchQuickActions({
      projects: [],
      experiments: [{ id: 'e1', name: 'baseline', workspaceId: 'wt-a' }],
      insideProject: true,
      activeProject: PROJECT
    }).filter((action) => action.listKind)
    expect(listed.map((action) => action.id)).not.toContain('research:experiment:e1')
    expect(listed.map((action) => action.id)).not.toContain('research:settings')
  })
})

describe('Cmd+J destinations inside a project', () => {
  it("lists the pages in the tree's order, Terminal last", () => {
    const pages = actions()
      .map((action) => action.id.replace('research:', ''))
      .filter(
        (id) => !id.includes(':') && !['home', 'deadlines', 'compute', 'settings'].includes(id)
      )
    expect(pages).toEqual([
      'hub',
      'experiments',
      'writing',
      'figures',
      'rebuttal',
      'library',
      'terminal'
    ])
  })

  it.each([
    ['hub', 'chat'],
    ['experiments', 'experiments'],
    ['writing', 'writing'],
    ['figures', 'figures'],
    ['rebuttal', 'rebuttal'],
    ['library', 'library'],
    ['terminal', 'terminal']
  ])('opens %s as a hub panel, not the old full page', async (id, target) => {
    await run(id)
    expect(calls.openPage).toHaveBeenCalledWith(PROJECT, target)
    expect(calls.openView).not.toHaveBeenCalled()
  })

  it('reads the open project from the store when the palette had none', async () => {
    calls.fromStore.mockReturnValue(PROJECT)
    await run('writing', null)
    expect(calls.openPage).toHaveBeenCalledWith(PROJECT, 'writing')
  })

  it('falls back to the full page for a folder with no project', async () => {
    calls.fromStore.mockReturnValue(null)
    await run('library', null)
    expect(calls.openView).toHaveBeenCalledWith('research-library')
    expect(calls.openPage).not.toHaveBeenCalled()
  })

  it('opens one Experiment as its notebook panel', async () => {
    await run('experiment:e1')
    expect(calls.openExperiment).toHaveBeenCalledWith(PROJECT, {
      id: 'e1',
      name: 'baseline',
      workspaceId: 'wt-a'
    })
  })
})
