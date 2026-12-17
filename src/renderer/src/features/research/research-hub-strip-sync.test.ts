// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'

// The hub's tabs and the sidebar's Chats list read the same open chats from the same state, so
// closing a chat in one closes it in the other.

const host = vi.hoisted(() => {
  const holder: { tabs: Tab[] } = { tabs: [] }
  return holder
})
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('./research-window-tab-actions', () => ({
  // The host closes the chat: its tab leaves the workspace's list.
  closeResearchChatTab: vi.fn(async (tab: Tab) => {
    host.tabs = host.tabs.filter((entry) => entry.id !== tab.id)
    return true
  })
}))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))

const { researchHubStripView } = await import('./research-hub-strip-source')
const { researchSidebarProjectChats } = await import('./research-sidebar-tree-chats')
const { clearResearchHubChatClosing, closeResearchHubChat } =
  await import('./research-hub-chat-close')
const { useResearchHubChatTabs } = await import('./research-hub-chat-tabs')
import type { ResearchChatSessionTab } from './research-chat-session-tabs'

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }
const KEY = '["local","wt-1"]'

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

function chats(): ResearchChatSessionTab[] {
  return host.tabs.flatMap((tab) =>
    tab.contentType === 'agent-session' && tab.agentSessionAgent
      ? [
          {
            ...tab,
            contentType: 'agent-session' as const,
            agentSessionAgent: tab.agentSessionAgent
          }
        ]
      : []
  )
}

function views(reconciled = true) {
  const { tabs, closed } = useResearchHubChatTabs.getState()
  const common = {
    scope: SCOPE,
    chats: chats(),
    terminals: [],
    records: null,
    library: null,
    graphWorkers: new Set<string>()
  }
  const hub = researchHubStripView({
    ...common,
    stored: tabs[KEY],
    closedStack: closed[KEY] ?? [],
    saved: undefined,
    reconciled
  })
  const sidebar = researchSidebarProjectChats({
    ...common,
    stored: tabs,
    closed,
    saved: {},
    reconciled
  })
  return {
    strip: hub.strip,
    sidebar: sidebar.open.map(({ tab }) => tab.entityId).toSorted(),
    closed: sidebar.closed.map((entry) => [entry.sessionId, entry.name])
  }
}

beforeEach(() => {
  localStorage.clear()
  for (const id of ['a', 'b', 'c']) {
    clearResearchHubChatClosing(id)
  }
  host.tabs = [
    chatTab('a', 'Plan the ablations', 1),
    chatTab('b', 'Draft the method', 2),
    chatTab('c', 'Check the seeds', 3)
  ]
  useResearchHubChatTabs.setState({ tabs: { [KEY]: ['a', 'b', 'c'] }, closed: {} })
})

describe('the hub and the sidebar show one set of open chats', () => {
  it('lists the same chats in both', () => {
    expect(views()).toEqual({ strip: ['a', 'b', 'c'], sidebar: ['a', 'b', 'c'], closed: [] })
  })

  it('takes a chat closed from its tab out of both, and lists it under Closed', async () => {
    closeResearchHubChat({ scope: SCOPE, tab: chats()[1], strip: ['a', 'b', 'c'], listed: true })
    await vi.waitFor(() => expect(host.tabs).toHaveLength(2))
    expect(views()).toEqual({
      strip: ['a', 'c'],
      sidebar: ['a', 'c'],
      closed: [['b', 'Draft the method']]
    })
  })

  it('lists a chat started elsewhere (a phone, an agent) in the sidebar, not as a tab', () => {
    host.tabs = [...host.tabs, chatTab('phone', 'From the phone', 9)]
    expect(views()).toMatchObject({
      strip: ['a', 'b', 'c'],
      sidebar: ['a', 'b', 'c', 'phone']
    })
  })

  it("shows a 1.4.1 project's hidden chats under Closed, not as open, until it is settled", () => {
    useResearchHubChatTabs.setState({
      tabs: { [KEY]: ['a'] },
      closed: { [KEY]: [{ sessionId: 'b', index: 1 }] }
    })
    expect(views(false)).toEqual({
      strip: ['a'],
      sidebar: ['a'],
      closed: [
        ['b', 'Draft the method'],
        ['c', 'Check the seeds']
      ]
    })
  })
})
