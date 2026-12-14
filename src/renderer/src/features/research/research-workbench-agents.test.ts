import { describe, expect, it } from 'vitest'
import type { ResearchDelegationRecord } from '../../../../shared/research/research-records'
import type { Tab } from '../../../../shared/tab-types'
import type { TerminalTab } from '../../../../shared/terminal-tab-types'
import { researchWorkbenchAgentGroups, researchWorkbenchTasks } from './research-workbench-agents'
import type { ResearchDelegationRow } from './use-research-delegation-rows'

function terminalTab(id: string, worktreeId: string, overrides: Partial<Tab> = {}): Tab {
  return {
    id: `tab-${id}`,
    entityId: id,
    groupId: 'group',
    worktreeId,
    executionHostId: 'local',
    contentType: 'terminal',
    label: `Agent ${id}`,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0,
    ...overrides
  }
}

function terminal(id: string, worktreeId: string, launchAgent = true): TerminalTab {
  return {
    id,
    worktreeId,
    ptyId: `pty-${id}`,
    title: id,
    customTitle: null,
    color: null,
    sortOrder: 0,
    createdAt: 0,
    ...(launchAgent ? { launchAgent: 'claude' as const } : {})
  }
}

function delegation(id: string): ResearchDelegationRecord {
  return {
    id,
    sourceWorkspaceId: 'main',
    sourceHostId: 'local',
    sourceExperimentId: null,
    targetWorkspaceId: 'main',
    targetHostId: 'local',
    targetLabel: 'main',
    agent: 'claude',
    task: `task ${id}`,
    tabId: null,
    sessionId: null,
    state: 'ready',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z'
  }
}

const WORKSPACES = [
  { id: 'main', name: 'main', branch: 'main', executionHostId: 'local' as const, isMain: true },
  { id: 'try', name: 'try-lr', branch: 'try-lr', executionHostId: 'local' as const, isMain: false }
]

function groups(
  options: {
    tabs?: Record<string, Tab[]>
    terminals?: Record<string, TerminalTab[]>
    slackTasks?: ResearchDelegationRecord[]
    workers?: string[]
  } = {}
) {
  return researchWorkbenchAgentGroups({
    workspaces: WORKSPACES,
    unifiedTabsByWorktree: options.tabs ?? {},
    terminalTabsByWorktree: options.terminals ?? {},
    resolveHost: () => 'local',
    records: null,
    slackTasks: options.slackTasks ?? [],
    workerTabIds: new Set(options.workers ?? [])
  })
}

describe('research Workbench agent groups', () => {
  it('groups agent terminals by workspace, the main one first', () => {
    const result = groups({
      tabs: {
        main: [terminalTab('a', 'main')],
        try: [terminalTab('b', 'try'), terminalTab('c', 'try')]
      },
      terminals: {
        main: [terminal('a', 'main')],
        try: [terminal('b', 'try'), terminal('c', 'try')]
      }
    })
    expect(result.map((group) => [group.name, group.agents.map((entry) => entry.id)])).toEqual([
      ['main', ['tab-a']],
      ['try-lr', ['tab-b', 'tab-c']]
    ])
    expect(result[0].agents[0]).toEqual({
      id: 'tab-a',
      terminalId: 'a',
      label: 'Agent a',
      workspaceId: 'main',
      hostId: 'local'
    })
  })

  it('leaves out plain terminals, agent chats and terminals shown as chats', () => {
    const result = groups({
      tabs: {
        main: [
          terminalTab('plain', 'main'),
          terminalTab('chatty', 'main', { viewMode: 'chat' }),
          terminalTab('session', 'main', { contentType: 'agent-session' })
        ]
      },
      terminals: {
        main: [terminal('plain', 'main', false), terminal('chatty', 'main')]
      }
    })
    expect(result[0].agents).toEqual([])
  })

  it('labels an agent by its own title first', () => {
    const result = groups({
      tabs: { main: [terminalTab('a', 'main', { customLabel: 'Sweep babysitter' })] },
      terminals: { main: [terminal('a', 'main')] }
    })
    expect(result[0].agents[0].label).toBe('Sweep babysitter')
  })

  it('hides a worker an orchestrating agent started, unless it is pinned', () => {
    const result = groups({
      tabs: {
        main: [
          terminalTab('a', 'main'),
          terminalTab('w', 'main'),
          terminalTab('p', 'main', { isPinned: true })
        ]
      },
      terminals: { main: [terminal('a', 'main'), terminal('w', 'main'), terminal('p', 'main')] },
      workers: ['tab-w', 'tab-p']
    })
    expect(result[0].agents.map((entry) => entry.id)).toEqual(['tab-a', 'tab-p'])
  })

  it("hides a background task's agent until it is promoted to the Workbench", () => {
    const task = (visible: boolean): ResearchDelegationRecord => ({
      ...delegation('d1'),
      sourceWorkspaceId: 'main',
      targetWorkspaceId: 'main',
      tabId: 'tab-a',
      workbenchVisible: visible
    })
    const options = {
      tabs: { main: [terminalTab('a', 'main')] },
      terminals: { main: [terminal('a', 'main')] }
    }
    expect(groups({ ...options, slackTasks: [task(false)] })[0].agents).toEqual([])
    expect(groups({ ...options, slackTasks: [task(true)] })[0].agents).toHaveLength(1)
  })
})

describe('research Workbench tasks', () => {
  function row(
    id: string,
    phase: ResearchDelegationRow['activity']['phase'],
    overrides: Partial<ResearchDelegationRow> = {}
  ): ResearchDelegationRow {
    return {
      delegation: {
        ...delegation(id),
        sourceWorkspaceId: 'main',
        targetWorkspaceId: 'try',
        targetHostId: 'local'
      },
      tab: undefined,
      status: null,
      reachable: true,
      activity: { phase, label: `label ${phase}`, observedAt: 0, leavesAt: null },
      live: phase !== 'finished',
      active: phase === 'running',
      ...overrides
    }
  }

  it('lists the tasks still in play with where they run', () => {
    const tab = terminalTab('a', 'try')
    expect(
      researchWorkbenchTasks([
        row('1', 'running', { tab }),
        row('2', 'attention'),
        row('3', 'failed')
      ])
    ).toEqual([
      {
        id: '1',
        task: 'task 1',
        phase: 'running',
        detail: 'label running',
        sourceWorkspaceId: 'main',
        workspaceId: 'try',
        hostId: 'local',
        tabId: 'tab-a'
      },
      expect.objectContaining({ id: '2', phase: 'attention', tabId: null }),
      expect.objectContaining({ id: '3', phase: 'failed' })
    ])
  })

  it('drops finished and dismissed tasks', () => {
    expect(
      researchWorkbenchTasks([row('1', 'finished'), row('2', 'running', { live: false })])
    ).toEqual([])
  })
})
