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

describe('Cmd+J destinations inside a project', () => {
  it("lists the pages in the tree's order, Workbench last", () => {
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
      'workbench'
    ])
  })

  it.each([
    ['hub', 'chat'],
    ['experiments', 'experiments'],
    ['writing', 'writing'],
    ['figures', 'figures'],
    ['rebuttal', 'rebuttal'],
    ['library', 'library'],
    ['workbench', 'workbench']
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
