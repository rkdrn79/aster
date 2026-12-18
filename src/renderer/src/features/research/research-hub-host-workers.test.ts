// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ResearchWorkerEntry } from '../../../../shared/research/research-inbox'

// A host's art director (started on the server, Mac off) is a worker of the chat that asked for it:
// it is never a hub tab on its own, never under Chats or Closed, and the 1.4.1 upgrade never
// closes it. Its ledger row says so, including a row a host before 1.4.3 wrote with no parent.

vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))

const { researchHubStripView } = await import('./research-hub-strip-source')
const { researchSidebarProjectChats } = await import('./research-sidebar-tree-chats')
const {
  forgetResearchHostWorkers,
  noteResearchHostWorkers,
  researchHostWorkerScopesNow,
  researchHostWorkerSet,
  researchHostWorkerTabIds
} = await import('./research-host-workers')
import type { ResearchChatSessionTab } from './research-chat-session-tabs'

const SCOPE = { hostId: 'ssh:gpu-server', workspaceId: 'wt-1' }
const KEY = JSON.stringify([SCOPE.hostId, SCOPE.workspaceId])

function chatTab(entityId: string, label: string, createdAt: number): ResearchChatSessionTab {
  return {
    id: `structured-agent-session-${entityId}`,
    entityId,
    groupId: 'g',
    worktreeId: 'wt-1',
    contentType: 'agent-session',
    agentSessionAgent: 'claude',
    label,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt
  }
}

function entry(
  sessionId: string,
  overrides: Partial<ResearchWorkerEntry> = {}
): ResearchWorkerEntry {
  return {
    id: `row-${sessionId}`,
    kind: 'art-director',
    state: 'idle',
    worktreeId: 'wt-1',
    label: 'Art director · fig-teaser',
    startedAt: '2026-12-18T01:00:00.000Z',
    endedAt: null,
    startedBy: 'agent',
    chat: { sessionId, provider: 'claude' },
    detail: null,
    ...overrides
  }
}

function view(chats: ResearchChatSessionTab[], options: Partial<{ reconciled: boolean }> = {}) {
  return researchHubStripView({
    scope: SCOPE,
    chats,
    terminals: [],
    records: null,
    library: null,
    graphWorkers: new Set(),
    hostWorkers: researchHostWorkerSet(SCOPE),
    stored: options.reconciled === false ? undefined : ['paper-chat'],
    closedStack: [],
    saved: undefined,
    reconciled: options.reconciled ?? true
  })
}

afterEach(() => forgetResearchHostWorkers())

describe('host workers in the hub and the sidebar', () => {
  const paper = chatTab('paper-chat', 'Paper', 1)
  // The provider named these itself, as the server's art directors were.
  const critics = [1, 2, 3, 4].map((n) => chatTab(`critic-${n}`, `Fig ${n} Art Direction`, 10 + n))

  it('keeps the host’s art directors out of the hub’s chats, its strip and the chat it picks', () => {
    noteResearchHostWorkers(SCOPE, [
      entry('critic-1', { parentSessionId: 'paper-chat', target: '.aster/figures/fig-1' }),
      entry('critic-2', { parentSessionId: 'paper-chat', target: '.aster/figures/fig-2' }),
      // Rows a host before 1.4.3 wrote: no parent, no target, still workers.
      entry('critic-3'),
      entry('critic-4')
    ])
    const shown = view([paper, ...critics])
    expect(shown.hubChats.map((tab) => tab.entityId)).toEqual(['paper-chat'])
    expect(shown.pageChats).toEqual([])
    expect(shown.strip).toEqual(['paper-chat'])
    expect(shown.closed).toEqual([])
  })

  it('never lists them under Chats or Closed, before or after the 1.4.1 upgrade settles', () => {
    noteResearchHostWorkers(
      SCOPE,
      critics.map((tab) => entry(tab.entityId))
    )
    for (const reconciled of [false, true]) {
      const sidebar = researchSidebarProjectChats({
        scope: SCOPE,
        chats: [paper, ...critics],
        terminals: [],
        records: null,
        library: null,
        graphWorkers: new Set(),
        hostWorkers: researchHostWorkerSet(SCOPE),
        stored: reconciled ? { [KEY]: ['paper-chat'] } : {},
        closed: {},
        saved: {},
        reconciled
      })
      expect(sidebar.open.map(({ tab }) => tab.entityId)).toEqual(['paper-chat'])
      // Why it matters: the upgrade closes on their host the chats Closed holds for it.
      expect(sidebar.closed).toEqual([])
      expect(sidebar.hubSessionId).toBe('paper-chat')
    }
  })

  it('drops a worker a person closed in 1.4.2 from Closed, by its ledger row or Aster’s own title', () => {
    noteResearchHostWorkers(SCOPE, [entry('critic-1')])
    const closed = researchHubStripView({
      scope: SCOPE,
      chats: [paper],
      terminals: [],
      records: null,
      library: null,
      graphWorkers: new Set(),
      hostWorkers: researchHostWorkerSet(SCOPE),
      stored: ['paper-chat'],
      closedStack: [
        { sessionId: 'critic-1', index: 1, name: 'Fig 1 Art Direction', at: 1 },
        { sessionId: 'desk-critic', index: 1, name: 'Art director · Teaser', at: 2 },
        { sessionId: 'old-chat', index: 1, name: 'Ablation plan', at: 3 }
      ],
      saved: undefined,
      reconciled: true
    }).closed
    expect(closed.map((chat) => chat.sessionId)).toEqual(['old-chat'])
  })

  it('keeps a worker the person started from the phone as their chat', () => {
    noteResearchHostWorkers(SCOPE, [
      entry('judge', { kind: 'sample-judge', startedBy: 'person', label: 'Sample judge · lora' })
    ])
    expect(researchHostWorkerSet(SCOPE).has('judge')).toBe(false)
    const shown = view([paper, chatTab('judge', 'Sample judge · lora', 5)])
    expect(shown.hubChats.map((tab) => tab.entityId)).toEqual(['judge', 'paper-chat'])
  })

  it('knows an art director this window started by the exact title Aster gave it, and no other', () => {
    const desktop = { ...chatTab('desk-critic', 'Claude', 5), customLabel: 'Art director · Teaser' }
    const person = chatTab('person-art', 'Teaser art direction ideas', 6)
    const shown = view([paper, desktop, person])
    expect(shown.hubChats.map((tab) => tab.entityId)).toEqual(['person-art', 'paper-chat'])
  })

  it('shows an art director the person opened on purpose as a tab, as 1.4.2 opens any chat', () => {
    noteResearchHostWorkers(SCOPE, [entry('critic-1', { parentSessionId: 'paper-chat' })])
    const shown = researchHubStripView({
      scope: SCOPE,
      chats: [paper, critics[0]!],
      terminals: [],
      records: null,
      library: null,
      graphWorkers: new Set(),
      hostWorkers: researchHostWorkerSet(SCOPE),
      stored: ['paper-chat', 'critic-1'],
      closedStack: [],
      saved: 'critic-1',
      reconciled: true
    })
    expect(shown.strip).toEqual(['paper-chat', 'critic-1'])
    expect(shown.hubChats.map((tab) => tab.entityId)).toEqual(['paper-chat'])
  })
})

describe('the Terminal page', () => {
  it('hides a host worker’s tab and a desktop art director’s, by the host that owns each', () => {
    noteResearchHostWorkers(SCOPE, [entry('critic-1')])
    const tabs = [
      chatTab('paper-chat', 'Paper', 1),
      chatTab('critic-1', 'Fig 1 Art Direction', 2),
      { ...chatTab('desk-critic', 'Claude', 3), customLabel: 'Art director · Teaser' }
    ]
    expect(
      researchHostWorkerTabIds(tabs, researchHostWorkerScopesNow(), () => SCOPE.hostId)
    ).toEqual(['structured-agent-session-critic-1', 'structured-agent-session-desk-critic'])
    // The same session id on another host is that host's chat.
    expect(researchHostWorkerTabIds(tabs, researchHostWorkerScopesNow(), () => 'local')).toEqual([
      'structured-agent-session-desk-critic'
    ])
  })
})

describe('reading a host’s ledger', () => {
  it('skips rows with no chat yet and leaves the set unchanged when nothing changed', () => {
    noteResearchHostWorkers(SCOPE, [entry('critic-1'), { ...entry('x'), chat: null }])
    const first = researchHostWorkerSet(SCOPE)
    expect([...first]).toEqual(['critic-1'])
    noteResearchHostWorkers(SCOPE, [entry('critic-1'), { ...entry('x'), chat: null }])
    expect(researchHostWorkerSet(SCOPE)).toBe(first)
    // A worker that only went from idle to working is the same set of chats.
    noteResearchHostWorkers(SCOPE, [entry('critic-1', { state: 'working' })])
    expect(researchHostWorkerSet(SCOPE)).toBe(first)
  })

  it('is per workspace and host: another workspace’s worker is not this one’s', () => {
    noteResearchHostWorkers({ ...SCOPE, workspaceId: 'wt-2' }, [entry('critic-1')])
    expect(researchHostWorkerSet(SCOPE).size).toBe(0)
  })
})
