// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

// A chat its host lists as open must not stay hidden under Closed on the desktop. The shape here is
// the one a person hit: a server chat closed on 1.4.5 while a send was in flight, opened again on
// the host, yet the desktop kept it under Closed and off the strip, so no click opened it.

vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}), subscribe: () => () => {} } }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))

const { researchHubStripView } = await import('./research-hub-strip-source')
const { rememberResearchHubClosedChat, saveResearchHubChatTabs, useResearchHubChatTabs } =
  await import('./research-hub-chat-tabs')
const {
  RESEARCH_HUB_CLOSE_SETTLE_MS,
  researchHubStripWithHostReopened,
  settleResearchHubHostReopens
} = await import('./research-hub-host-reopened')
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import type { ResearchHubClosedChatTab } from './research-hub-chat-tabs-model'

const NOW = 1_800_000_000_000
const SCOPE = { hostId: 'runtime:env-1', workspaceId: 'repo-1::/srv/project' }
const KEY = JSON.stringify([SCOPE.hostId, SCOPE.workspaceId])
const CHAT = 'claude_chat_a'
// The chat the strip still shows, beside the one the host lists again.
const OTHER = 'claude_chat_b'

function chatTab(entityId: string): ResearchChatSessionTab {
  return {
    id: `structured-agent-session-${entityId}`,
    entityId,
    groupId: 'g',
    worktreeId: SCOPE.workspaceId,
    executionHostId: 'runtime:env-1',
    contentType: 'agent-session',
    agentSessionAgent: 'claude',
    label: '',
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: NOW - 3_600_000
  }
}

function closedEntry(extra: Partial<ResearchHubClosedChatTab> = {}): ResearchHubClosedChatTab {
  return {
    sessionId: CHAT,
    index: 0,
    name: 'Mesh chat',
    agent: 'claude',
    at: NOW - 60_000,
    ...extra
  }
}

/** The hub and the sidebar, as they read one project, with the chats its host lists. */
function view(listedAgain: ResearchChatSessionTab[]) {
  const listed = [chatTab(OTHER), ...listedAgain]
  const { tabs, closed } = useResearchHubChatTabs.getState()
  return researchHubStripView({
    scope: SCOPE,
    chats: listed,
    terminals: [],
    records: null,
    library: null,
    graphWorkers: new Set<string>(),
    stored: tabs[KEY],
    closedStack: closed[KEY] ?? [],
    saved: undefined,
    // As on the machine that hit this: no project was ever settled by the 1.4.2 upgrade.
    reconciled: false
  })
}

function settle(listed: ReadonlySet<string> | null, settling = false): number | null {
  return settleResearchHubHostReopens({
    listed: (scope) => (scope.workspaceId === SCOPE.workspaceId ? listed : null),
    settling: () => settling,
    now: () => NOW
  })
}

beforeEach(() => {
  localStorage.clear()
  useResearchHubChatTabs.setState({ tabs: {}, closed: {} })
  saveResearchHubChatTabs(SCOPE, [OTHER])
  rememberResearchHubClosedChat(SCOPE, closedEntry())
})

describe('a chat its host lists again', () => {
  it('stays hidden under Closed without the reconcile (the drop)', () => {
    const shown = view([chatTab(CHAT)])
    expect(shown.strip).toEqual([OTHER])
    expect(shown.closed.map((chat) => chat.sessionId)).toEqual([CHAT])
  })

  it('goes back to its place on the strip and leaves Closed after a sync', () => {
    expect(settle(new Set([CHAT]))).toBeNull()

    const shown = view([chatTab(CHAT)])
    expect(shown.strip).toEqual([CHAT, OTHER])
    expect(shown.closed).toEqual([])
  })

  it('waits while its host does not list it, and comes back once it does', () => {
    settle(new Set())
    expect(view([]).strip).toEqual([OTHER])
    expect(view([]).closed.map((chat) => chat.sessionId)).toEqual([CHAT])

    settle(new Set([CHAT]))
    expect(view([chatTab(CHAT)]).strip).toEqual([CHAT, OTHER])
  })

  it('leaves a project alone while this window holds none of its tabs', () => {
    settle(null)
    expect(useResearchHubChatTabs.getState().tabs[KEY]).toEqual([OTHER])
  })
})

describe('researchHubStripWithHostReopened', () => {
  const base = { strip: [OTHER], listed: new Set([CHAT]), settling: () => false, now: NOW }

  it('does not judge a close its host may still be answering, and says when to look again', () => {
    const at = NOW - 5_000
    const result = researchHubStripWithHostReopened({ ...base, closed: [closedEntry({ at })] })
    expect(result.strip).toEqual([OTHER])
    expect(result.recheckInMs).toBe(RESEARCH_HUB_CLOSE_SETTLE_MS - 5_000)
  })

  it('does not judge a chat whose close is still under way', () => {
    const result = researchHubStripWithHostReopened({
      ...base,
      closed: [closedEntry()],
      settling: () => true
    })
    expect(result.strip).toEqual([OTHER])
    expect(result.recheckInMs).not.toBeNull()
  })

  it.each([
    ['a 1.4.1 hide, which the upgrade settles', { at: undefined }],
    ['a tab that only left the strip', { hidden: true as const }],
    ['a chat closed from the sidebar while it was not a tab', { untabbed: true as const }]
  ])('leaves %s alone', (_name, extra) => {
    const result = researchHubStripWithHostReopened({ ...base, closed: [closedEntry(extra)] })
    expect(result).toEqual({ strip: [OTHER], recheckInMs: null })
  })

  it('keeps the same list when nothing came back', () => {
    const strip = [OTHER]
    expect(
      researchHubStripWithHostReopened({ ...base, strip, closed: [], listed: new Set() }).strip
    ).toBe(strip)
  })
})
