// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'
import type { TerminalTab } from '../../../../shared/terminal-tab-types'
import type { AppState } from '@/store/types'

// 1.4.3 left the sidebar's Terminal space. Once per project, the live terminals that were not tabs
// become tabs at the end of the strip, so none is left with nowhere to show.

const mocks = vi.hoisted(() => {
  const holder: { workers: Set<string> } = { workers: new Set() }
  return holder
})
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: () => 'local'
}))
vi.mock('@/runtime/structured-agent-session-owner', () => ({
  structuredAgentSessionOwnerForTab: () => 'local'
}))
vi.mock('./research-orchestration-worker-tabs', () => ({
  researchOrchestrationWorkerContexts: () => [],
  researchOrchestrationWorkerTabIds: () => mocks.workers
}))

const {
  adoptResearchHubTerminals,
  researchAdoptableTerminalIds,
  useResearchHubTerminalAdoptionStore,
  withAdoptedResearchTerminals
} = await import('./research-hub-terminal-adoption')
const { researchHubChatTabList, useResearchHubChatTabs } = await import('./research-hub-chat-tabs')

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }
const KEY = '["local","wt-1"]'
const WORKSPACE = {
  id: 'wt-1',
  name: 'main',
  branch: 'main',
  executionHostId: undefined,
  isMain: true
}

function unified(id: string, over: Partial<Tab> = {}): Tab {
  return {
    id: `tab-${id}`,
    entityId: id,
    groupId: 'g',
    worktreeId: 'wt-1',
    contentType: 'terminal',
    label: `Terminal ${id}`,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0,
    ...over
  }
}

function terminal(id: string, launchAgent?: TerminalTab['launchAgent']): TerminalTab {
  return {
    id,
    ptyId: null,
    worktreeId: 'wt-1',
    title: `Terminal ${id}`,
    customTitle: null,
    color: null,
    sortOrder: 0,
    createdAt: 0,
    ...(launchAgent ? { launchAgent } : {})
  }
}

function state(tabs: Tab[], terminals: TerminalTab[]): AppState {
  // Only the two maps are read; the rest of the app state does not matter here.
  const partial: Partial<AppState> = {
    unifiedTabsByWorktree: { 'wt-1': tabs },
    tabsByWorktree: { 'wt-1': terminals }
  }
  return Object.assign(Object.create(null), partial)
}

beforeEach(() => {
  localStorage.clear()
  mocks.workers = new Set()
  useResearchHubChatTabs.setState({ tabs: { [KEY]: ['chat-a', 'terminal:t1'] }, closed: {} })
  useResearchHubTerminalAdoptionStore.setState({ byScope: {} })
})

describe('terminals become tabs once after the upgrade', () => {
  it('adds the ones not in the strip at its end, in order, keeping those already there', () => {
    expect(withAdoptedResearchTerminals(['chat-a', 'terminal:t1'], ['t1', 't2', 't3'])).toEqual([
      'chat-a',
      'terminal:t1',
      'terminal:t2',
      'terminal:t3'
    ])
  })

  it('does it once per project, and remembers it across restarts', () => {
    adoptResearchHubTerminals(SCOPE, ['t2'], 1000)
    expect(researchHubChatTabList(SCOPE)).toEqual(['chat-a', 'terminal:t1', 'terminal:t2'])
    adoptResearchHubTerminals(SCOPE, ['t3'], 2000)
    expect(researchHubChatTabList(SCOPE)).toEqual(['chat-a', 'terminal:t1', 'terminal:t2'])
    expect(
      JSON.parse(localStorage.getItem('aster.research-hub-terminal-tabs.adopted.v1') ?? '{}')
    ).toEqual({ [KEY]: 1000 })
  })

  it('takes the agent terminals the Terminal space listed, not plain shells, hidden tasks or workers', () => {
    mocks.workers = new Set(['tab-worker'])
    const records = {
      delegations: [
        {
          id: 'd1',
          targetWorkspaceId: 'wt-1',
          targetHostId: 'local',
          tabId: 'tab-hidden',
          workbenchVisible: false
        }
      ]
    }
    const ids = researchAdoptableTerminalIds(
      state(
        [unified('agent'), unified('shell'), unified('hidden'), unified('worker')],
        [
          terminal('agent', 'claude'),
          terminal('shell'),
          terminal('hidden', 'codex'),
          terminal('worker', 'codex')
        ]
      ),
      WORKSPACE,
      // Why the narrow cast-free shape: only the delegations are read.
      Object.assign(Object.create(null), records),
      []
    )
    expect(ids).toEqual(['agent'])
  })
})
