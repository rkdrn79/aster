import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asterSlurmJobComment } from '../../../../shared/research/research-gpu-policy'
import type { ResearchComputeJobEntry } from './research-compute-usage'
import type { ResearchHomeProject, ResearchHomeWorkspace } from './research-home-projects'

const mocks = vi.hoisted(() => {
  const records: { document: unknown } = { document: null }
  return {
    createTab: vi.fn(),
    openClaimRun: vi.fn(),
    openResearchProjectHub: vi.fn(),
    openResearchPanel: vi.fn(),
    startBackground: vi.fn(),
    load: vi.fn(),
    records
  }
})

vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ createTab: mocks.createTab }) }
}))
vi.mock('@/lib/launch-agent-tab-order', () => ({ persistAgentLaunchTabOrder: vi.fn() }))
vi.mock('@/lib/terminal-worktree-route', () => ({ resolveTerminalWorktreeRoute: () => null }))
vi.mock('@/runtime/web-runtime-session-environment', () => ({
  isWebRuntimeSessionActive: () => false
}))
vi.mock('./research-claims-open-run', () => ({ openClaimRun: mocks.openClaimRun }))
vi.mock('./research-sidebar-open', () => ({
  openResearchProjectHub: mocks.openResearchProjectHub
}))
vi.mock('./research-panel-dock-store', () => ({ openResearchPanel: mocks.openResearchPanel }))
vi.mock('./research-terminal-launch', () => ({
  startResearchTerminalInBackground: mocks.startBackground
}))
vi.mock('./research-records-store', () => ({
  useResearchRecords: {
    getState: () => ({ load: mocks.load, document: mocks.records.document })
  }
}))

const {
  openResearchJobLogTerminal,
  openResearchJobRun,
  researchJobProject,
  researchJobRunReference,
  researchJobTerminalWorkspace
} = await import('./research-compute-open-log')

function workspace(
  id: string,
  path: string,
  executionHostId: ResearchHomeWorkspace['executionHostId']
): ResearchHomeWorkspace {
  return {
    id,
    executionHostId,
    name: id,
    path,
    branch: null,
    isMain: true,
    isFolder: false,
    repoId: `repo-${id}`,
    lastVisitedAt: 0
  }
}

const denoisers: ResearchHomeProject = {
  key: 'project:p1',
  name: 'Denoisers',
  badgeColor: null,
  projectGroupId: null,
  lastVisitedAt: 0,
  workspaces: [
    workspace('mac', '/Users/me/denoisers', 'local'),
    workspace('vip-ws', '/home/me/denoisers', 'ssh:vip')
  ]
}
const other: ResearchHomeProject = {
  key: 'project:p2',
  name: 'Other',
  badgeColor: null,
  projectGroupId: null,
  lastVisitedAt: 0,
  workspaces: [workspace('gamma-ws', '/home/me/other', 'ssh:gamma')]
}
const projects = [denoisers, other]

function job(overrides: Partial<ResearchComputeJobEntry['job']> = {}): ResearchComputeJobEntry {
  return {
    targetId: 'vip',
    hostLabel: 'VEGA',
    attribution: null,
    job: {
      jobId: '481516',
      name: 'cand-seed3',
      state: 'R',
      reason: null,
      partition: 'a100',
      nodeCount: 1,
      nodes: 'gpu07',
      gpuCount: 4,
      timeUsed: null,
      timeLimit: null,
      submitTime: null,
      startTime: null,
      workDir: '/home/me/denoisers',
      command: null,
      comment: null,
      ...overrides
    }
  }
}

const attributed = {
  workspace: {
    path: '/home/me/denoisers',
    workspaceName: 'denoisers',
    projectKey: 'project:p1',
    projectName: 'Denoisers',
    badgeColor: null
  },
  matchedBy: 'cwd' as const
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createTab.mockReturnValue({ id: 'tab-log' })
  mocks.openClaimRun.mockResolvedValue(true)
  mocks.load.mockResolvedValue(undefined)
  mocks.records.document = {
    experiments: [
      { id: 'exp-1', catalogSlug: 'denoise-sweep', workspaceId: 'vip-ws', archived: false },
      { id: 'exp-2', catalogSlug: 'denoise-sweep', workspaceId: 'gamma-ws', archived: false }
    ]
  }
})

describe('researchJobProject', () => {
  it('finds the workspace on the job server by the folder the job ran in', () => {
    const found = researchJobProject(projects, { ...job(), attribution: attributed })
    expect(found?.project.key).toBe('project:p1')
    expect(found?.workspace?.id).toBe('vip-ws')
  })

  it('falls back to the project the job was submitted for when no folder matches', () => {
    const found = researchJobProject(
      projects,
      job({ comment: asterSlurmJobComment('project:p2', 'denoise-sweep/seed-1') })
    )
    expect(found?.project.key).toBe('project:p2')
    expect(found?.workspace).toBeNull()
  })

  it('knows nothing of a job outside every open project', () => {
    expect(researchJobProject(projects, job())).toBeNull()
  })
})

describe('a job linked to a Run', () => {
  const linked = job({ comment: asterSlurmJobComment('project:p1', 'denoise-sweep/seed-1') })

  it('reads the Run name from the job tag', () => {
    expect(researchJobRunReference(linked)).toBe('denoise-sweep/seed-1')
    expect(researchJobRunReference(job())).toBeNull()
  })

  it('opens the Run in its project, in the Experiment of that project only', async () => {
    expect(await openResearchJobRun({ ...linked, attribution: attributed }, projects)).toBe(true)
    expect(mocks.openResearchProjectHub).toHaveBeenCalledWith(denoisers.workspaces[1])
    expect(mocks.openClaimRun).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'exp-1' }),
      'denoise-sweep/seed-1'
    )
  })

  it('does nothing when the job has no Run, or no Experiment here holds it', async () => {
    expect(await openResearchJobRun(job({ comment: null }), projects)).toBe(false)
    mocks.records.document = { experiments: [] }
    expect(await openResearchJobRun({ ...linked, attribution: attributed }, projects)).toBe(false)
    expect(mocks.openClaimRun).not.toHaveBeenCalled()
  })
})

describe('following a job log in a Terminal', () => {
  it('starts a terminal on the job server running tail, and shows it in the project hub', () => {
    const opened = openResearchJobLogTerminal(
      { ...job(), attribution: attributed },
      '/home/me/denoisers/logs/a.out',
      projects
    )
    expect(opened).toEqual({ tabId: 'tab-log' })
    expect(mocks.createTab).toHaveBeenCalledWith(
      'vip-ws',
      undefined,
      undefined,
      expect.objectContaining({
        pendingStartup: { command: 'tail -n 200 -f /home/me/denoisers/logs/a.out' },
        quickCommandLabel: 'Log 481516'
      })
    )
    expect(mocks.openResearchPanel).toHaveBeenCalledWith(
      { kind: 'terminal', target: 'tab-log' },
      { projectKey: 'project:p1' }
    )
    expect(mocks.openResearchProjectHub).toHaveBeenCalledWith(denoisers.workspaces[1])
  })

  it('uses any open project on that server when the job belongs to none', () => {
    expect(researchJobTerminalWorkspace(projects, job())?.workspace?.id).toBe('vip-ws')
    expect(
      researchJobTerminalWorkspace(projects, { ...job(), targetId: 'gamma' })?.workspace?.id
    ).toBe('gamma-ws')
  })

  it('starts nothing when no open project is on that server', () => {
    expect(researchJobTerminalWorkspace(projects, { ...job(), targetId: 'elsewhere' })).toBeNull()
    expect(
      openResearchJobLogTerminal({ ...job(), targetId: 'elsewhere' }, '/home/me/a.out', projects)
    ).toBeNull()
    expect(mocks.createTab).not.toHaveBeenCalled()
  })
})
