// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import type { ResearchHubStripView } from './research-hub-strip-source'

// The 1.4.2 upgrade of a project that 1.4.1 left with chats its strip had hidden.

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }) }))
vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ unifiedTabsByWorktree: {} }), subscribe: () => () => {} }
}))
vi.mock('@/lib/activate-ai-vault-structured-session', () => ({
  refreshStructuredSessionTabs: vi.fn()
}))
vi.mock('./research-graph-client', () => ({ listResearchGraphs: vi.fn(async () => []) }))
vi.mock('./research-window-tab-actions', () => ({ closeResearchChatTab: vi.fn() }))
vi.mock('./research-hub-strip-source', () => ({ researchHubStripViewNow: vi.fn() }))
vi.mock('./research-records-store', () => ({
  useResearchRecords: { getState: () => ({ document: {}, load: async () => undefined }) }
}))
vi.mock('./research-library-store', () => ({
  useResearchLibrary: { getState: () => ({ document: {}, load: async () => undefined }) }
}))

const { reconcileResearchHubChats, resetResearchHubReconcileForTests } =
  await import('./research-hub-chat-reconcile')
const { researchHubReconciled, useResearchHubReconciledStore } =
  await import('./research-hub-chat-reconciled')
const { researchHubChatTabList, researchHubClosedChatTabs, useResearchHubChatTabs } =
  await import('./research-hub-chat-tabs')
const { researchHubClosingChats } = await import('./research-hub-chat-close')

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }

function chat(entityId: string, label: string): ResearchChatSessionTab {
  return {
    id: `structured-agent-session-${entityId}`,
    entityId,
    groupId: 'g',
    worktreeId: 'wt-1',
    contentType: 'agent-session',
    agentSessionAgent: 'claude',
    label,
    customLabel: entityId === 'renamed' ? label : null,
    color: null,
    sortOrder: 0,
    createdAt: 0
  }
}

const CHATS = [
  chat('shown', 'Method draft'),
  chat('old', 'Seed sweep'),
  chat('busy', 'Long training run'),
  chat('renamed', 'Ablation plan')
]

function view(over: Partial<ResearchHubStripView> = {}): ResearchHubStripView {
  return {
    strip: ['shown'],
    pending: ['renamed', 'busy', 'old'],
    hubChats: CHATS,
    pageChats: [],
    chats: CHATS,
    closed: [],
    ...over
  }
}

type Deps = NonNullable<Parameters<typeof reconcileResearchHubChats>[1]>

function deps(over: Partial<Deps> = {}) {
  const run = {
    refresh: vi.fn<Deps['refresh']>(async () => true),
    view: vi.fn<Deps['view']>(() => view()),
    busy: (tab: ResearchChatSessionTab) => tab.entityId === 'busy',
    watching: vi.fn<Deps['watching']>(async () => false),
    closeOnHost: vi.fn<Deps['closeOnHost']>(async () => true),
    notify: vi.fn<Deps['notify']>()
  }
  return Object.assign(run, over)
}

beforeEach(() => {
  localStorage.clear()
  useResearchHubChatTabs.setState({ tabs: {}, closed: {} })
  useResearchHubReconciledStore.setState({ byScope: {} })
  resetResearchHubReconcileForTests()
})

describe('settling a 1.4.1 project', () => {
  it('closes the chats the strip left out on their host and lists them under Closed', async () => {
    const run = deps()
    expect(await reconcileResearchHubChats(SCOPE, run, 1000)).toBe('done')
    expect(run.closeOnHost.mock.calls.map(([tab]) => tab.entityId)).toEqual(['renamed', 'old'])
    expect(researchHubReconciled(SCOPE)).toBe(true)
    // Newest on top of Closed, each by the name it had.
    expect(
      researchHubClosedChatTabs(SCOPE)
        .toReversed()
        .map((entry) => [entry.sessionId, entry.name, entry.renamed ?? false])
    ).toEqual([
      ['renamed', 'Ablation plan', true],
      ['old', 'Seed sweep', false]
    ])
    expect(run.notify).toHaveBeenCalledWith(2)
  })

  it('leaves a chat that is working right now running, as a tab', async () => {
    await reconcileResearchHubChats(SCOPE, deps(), 1000)
    expect(researchHubChatTabList(SCOPE)).toEqual(['shown', 'busy'])
  })

  it('leaves a chat that owns active watches or a sweep open, so its results reach it', async () => {
    const run = deps({
      watching: vi.fn<Deps['watching']>(async (_scope, tab) => tab.entityId === 'old')
    })
    await reconcileResearchHubChats(SCOPE, run, 1000)
    expect(run.watching.mock.calls.map(([, tab]) => tab.entityId).toSorted()).toEqual([
      'busy',
      'old',
      'renamed'
    ])
    expect(researchHubChatTabList(SCOPE)).toEqual(['shown', 'busy', 'old'])
    expect(run.closeOnHost.mock.calls.map(([tab]) => tab.entityId)).toEqual(['renamed'])
    expect(researchHubClosedChatTabs(SCOPE).map((entry) => entry.sessionId)).toEqual(['renamed'])
  })

  it('keeps the strip from adding back a chat it is closing', async () => {
    const finishes: ((closed: boolean) => void)[] = []
    const run = deps({
      closeOnHost: vi.fn(() => new Promise<boolean>((resolve) => finishes.push(resolve)))
    })
    const settled = reconcileResearchHubChats(SCOPE, run, 1000)
    await vi.waitFor(() => expect(run.closeOnHost).toHaveBeenCalledTimes(2))
    expect(researchHubClosingChats()).toEqual(new Set(['renamed', 'old']))
    for (const finish of finishes) {
      finish(true)
    }
    await settled
  })

  it('keeps a chat its host would not close out of Closed, so the strip shows it again', async () => {
    const run = deps({
      closeOnHost: vi.fn(async (tab: ResearchChatSessionTab) => tab.entityId !== 'old')
    })
    await reconcileResearchHubChats(SCOPE, run, 1000)
    expect(researchHubClosedChatTabs(SCOPE).map((entry) => entry.sessionId)).toEqual(['renamed'])
    expect(run.notify).toHaveBeenCalledWith(1)
  })

  it('waits while the host cannot be asked, and tries again later, not at once', async () => {
    const run = deps({ refresh: vi.fn(async () => false) })
    expect(await reconcileResearchHubChats(SCOPE, run, 1000)).toBe('waiting')
    expect(researchHubReconciled(SCOPE)).toBe(false)
    expect(run.closeOnHost).not.toHaveBeenCalled()
    run.refresh.mockResolvedValue(true)
    expect(await reconcileResearchHubChats(SCOPE, run, 2000)).toBe('waiting')
    expect(await reconcileResearchHubChats(SCOPE, run, 30_000)).toBe('done')
  })

  it('waits until the records that tell subtasks and workers apart are there', async () => {
    const run = deps({ view: vi.fn(() => null) })
    expect(await reconcileResearchHubChats(SCOPE, run, 1000)).toBe('waiting')
    expect(run.closeOnHost).not.toHaveBeenCalled()
  })

  it('does nothing for a project already settled, here or in another window', async () => {
    const run = deps()
    await reconcileResearchHubChats(SCOPE, run, 1000)
    run.closeOnHost.mockClear()
    expect(await reconcileResearchHubChats(SCOPE, run, 99_000)).toBe('done')
    expect(run.closeOnHost).not.toHaveBeenCalled()
  })

  it('says nothing when there was nothing to close', async () => {
    const run = deps({ view: vi.fn(() => view({ pending: [] })) })
    await reconcileResearchHubChats(SCOPE, run, 1000)
    expect(run.notify).not.toHaveBeenCalled()
    expect(researchHubReconciled(SCOPE)).toBe(true)
  })
})
