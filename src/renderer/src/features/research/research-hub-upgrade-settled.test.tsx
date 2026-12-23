// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'

// The 1.4.1 → 1.4.2 upgrade no longer closes anything. A project it never settled (on some machines
// it never finished) lists every chat its server has open as open, and opening its hub closes no
// chat on any server.

const host = vi.hoisted(() => {
  const tabs: Tab[] = []
  return { tabs, closeChat: vi.fn(async () => true) }
})
vi.mock('@/store', () => {
  const state = () => ({ unifiedTabsByWorktree: { 'wt-1': host.tabs }, tabsByWorktree: {} })
  return {
    useAppStore: Object.assign(
      (selector: (value: ReturnType<typeof state>) => unknown) => selector(state()),
      { getState: state, subscribe: () => () => undefined }
    )
  }
})
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
vi.mock('./research-window-tab-actions', () => ({ closeResearchChatTab: host.closeChat }))
vi.mock('./research-hub-terminal-adoption', () => ({
  useResearchHubTerminalAdoptionOnce: () => undefined
}))

const { researchHubReconciled } = await import('./research-hub-chat-reconciled')
const { researchHubStripView } = await import('./research-hub-strip-source')
const { researchSidebarProjectChats } = await import('./research-sidebar-tree-chats')
const { saveResearchHubChatTabs, useResearchHubChatTabs } = await import('./research-hub-chat-tabs')
const { useResearchHubStripActions } = await import('./use-research-hub-strip-actions')
import type { ResearchChatSessionTab } from './research-chat-session-tabs'

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }
const KEY = JSON.stringify([SCOPE.hostId, SCOPE.workspaceId])

function chatTab(entityId: string, createdAt: number): ResearchChatSessionTab {
  return {
    id: `structured-agent-session-${entityId}`,
    entityId,
    groupId: 'g',
    worktreeId: 'wt-1',
    contentType: 'agent-session',
    agentSessionAgent: 'claude',
    label: entityId,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt
  }
}

const ON_STRIP = chatTab('on-strip', 2)
// A chat 1.4.1's × only hid: its server still lists it, and the strip does not.
const HIDDEN_BY_1_4_1 = chatTab('hidden-by-1-4-1', 1)

beforeEach(() => {
  localStorage.clear()
  host.closeChat.mockClear()
  host.tabs = [ON_STRIP, HIDDEN_BY_1_4_1]
  useResearchHubChatTabs.setState({ tabs: {}, closed: {} })
  saveResearchHubChatTabs(SCOPE, [ON_STRIP.entityId])
})

describe('a project the 1.4.2 upgrade never settled', () => {
  it('counts as settled with no marker saved', () => {
    expect(localStorage.getItem('aster.research-hub-chat-tabs.reconciled.v1')).toBeNull()
    expect(researchHubReconciled(SCOPE)).toBe(true)
  })

  it('lists every chat its server has open as open, and none under Closed', () => {
    const common = {
      scope: SCOPE,
      chats: [ON_STRIP, HIDDEN_BY_1_4_1],
      terminals: [],
      records: null,
      library: null,
      graphWorkers: new Set<string>(),
      reconciled: researchHubReconciled(SCOPE)
    }
    const { tabs, closed } = useResearchHubChatTabs.getState()
    const hub = researchHubStripView({
      ...common,
      stored: tabs[KEY],
      closedStack: closed[KEY] ?? [],
      saved: undefined
    })
    const sidebar = researchSidebarProjectChats({ ...common, stored: tabs, closed, saved: {} })

    expect(hub.strip).toEqual([ON_STRIP.entityId])
    expect(hub.pending).toEqual([])
    expect(hub.closed).toEqual([])
    expect(sidebar.open.map(({ tab }) => tab.entityId).toSorted()).toEqual(
      [HIDDEN_BY_1_4_1.entityId, ON_STRIP.entityId].toSorted()
    )
    expect(sidebar.closed).toEqual([])
  })

  it('closes no chat on its server when its hub opens', async () => {
    renderHook(() =>
      useResearchHubStripActions({
        scope: SCOPE,
        strip: [ON_STRIP.entityId],
        shown: ON_STRIP.entityId,
        byId: new Map(host.tabs.map((tab) => [tab.entityId, chatTab(tab.entityId, 0)])),
        listed: new Set(host.tabs.map((tab) => tab.entityId)),
        reconciled: researchHubReconciled(SCOPE),
        onShowChat: vi.fn()
      })
    )
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(host.closeChat).not.toHaveBeenCalled()
    expect(useResearchHubChatTabs.getState().closed[KEY] ?? []).toEqual([])
  })
})
