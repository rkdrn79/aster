// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { bindResearchHubChat, researchHubSessionId, useResearchHubChat } from './research-hub-chat'
import {
  closeResearchHubChatTab,
  followResearchHubChatTabsFromOtherWindows,
  forgetResearchHubChatTab,
  moveResearchHubChatTab,
  readResearchHubChatTabs,
  readResearchHubClosedChatTabs,
  reopenResearchHubChatTab,
  RESEARCH_HUB_CHAT_TABS_STORAGE_KEY,
  RESEARCH_HUB_CLOSED_CHAT_TABS_STORAGE_KEY,
  researchHubChatTabList,
  researchHubClosedChatTabs,
  seedResearchHubChatTabs,
  useResearchHubChatTabs
} from './research-hub-chat-tabs'

const PROJECT = { hostId: 'local', workspaceId: 'wt-1' }
const OTHER = { hostId: 'local', workspaceId: 'wt-2' }
const KEY = '["local","wt-1"]'

const chat = (entityId: string, createdAt: number, lastFocusedAt?: number) => ({
  entityId,
  createdAt,
  ...(lastFocusedAt === undefined ? {} : { lastFocusedAt })
})

beforeEach(() => {
  localStorage.clear()
  useResearchHubChat.setState({ sessions: {} })
  useResearchHubChatTabs.setState({ tabs: {}, closed: {} })
})

describe('open chat tabs', () => {
  it('opens or focuses a tab whenever the hub shows a chat, per project', () => {
    bindResearchHubChat(PROJECT, 'a')
    bindResearchHubChat(PROJECT, 'b')
    bindResearchHubChat(PROJECT, 'a')
    bindResearchHubChat(OTHER, 'z')
    expect(researchHubChatTabList(PROJECT)).toEqual(['a', 'b'])
    expect(researchHubChatTabList(OTHER)).toEqual(['z'])
    expect(useResearchHubChat.getState().sessions[KEY]).toBe('a')
  })

  it('keeps open tabs and their order across a reload', () => {
    bindResearchHubChat(PROJECT, 'a')
    bindResearchHubChat(PROJECT, 'b')
    bindResearchHubChat(PROJECT, 'c')
    moveResearchHubChatTab(PROJECT, 'c', 0, ['a', 'b', 'c'])
    closeResearchHubChatTab(PROJECT, 'b', ['c', 'a', 'b'])
    expect(readResearchHubChatTabs()[KEY]).toEqual(['c', 'a'])
    useResearchHubChatTabs.setState({ tabs: readResearchHubChatTabs() })
    expect(researchHubChatTabList(PROJECT)).toEqual(['c', 'a'])
  })

  it('writes the strip as drawn, so tabs of chats deleted elsewhere leave storage too', () => {
    bindResearchHubChat(PROJECT, 'a')
    bindResearchHubChat(PROJECT, 'gone')
    bindResearchHubChat(PROJECT, 'b')
    closeResearchHubChatTab(PROJECT, 'b', ['a', 'b'])
    expect(researchHubChatTabList(PROJECT)).toEqual(['a'])
  })

  it('seeds a project with the chat it showed before tabs, only once', () => {
    seedResearchHubChatTabs(PROJECT, 'legacy')
    expect(researchHubChatTabList(PROJECT)).toEqual(['legacy'])
    closeResearchHubChatTab(PROJECT, 'legacy', ['legacy'])
    seedResearchHubChatTabs(PROJECT, 'legacy')
    expect(researchHubChatTabList(PROJECT)).toEqual([])
  })

  it('drops a deleted chat from its own project only', () => {
    bindResearchHubChat(PROJECT, 'a')
    bindResearchHubChat(PROJECT, 'b')
    bindResearchHubChat(OTHER, 'b')
    forgetResearchHubChatTab(PROJECT, 'b')
    expect(researchHubChatTabList(PROJECT)).toEqual(['a'])
    expect(researchHubChatTabList(OTHER)).toEqual(['b'])
  })

  it('keeps tabs another window saved since this one loaded', () => {
    bindResearchHubChat(PROJECT, 'a')
    localStorage.setItem(
      RESEARCH_HUB_CHAT_TABS_STORAGE_KEY,
      JSON.stringify({ ...readResearchHubChatTabs(), '["local","side"]': ['s1', 's2'] })
    )
    bindResearchHubChat(PROJECT, 'b')
    expect(readResearchHubChatTabs()).toEqual({
      '["local","side"]': ['s1', 's2'],
      [KEY]: ['a', 'b']
    })
  })

  it("follows another window's tabs", () => {
    followResearchHubChatTabsFromOtherWindows()
    localStorage.setItem(RESEARCH_HUB_CHAT_TABS_STORAGE_KEY, JSON.stringify({ [KEY]: ['x', 'y'] }))
    window.dispatchEvent(new StorageEvent('storage', { key: RESEARCH_HUB_CHAT_TABS_STORAGE_KEY }))
    expect(researchHubChatTabList(PROJECT)).toEqual(['x', 'y'])
  })
})

describe('the chat the hub shows with tabs', () => {
  const chats = [chat('a', 1, 30), chat('b', 2, 50), chat('c', 3, 10)]

  it('shows the picked chat while its tab is open', () => {
    expect(researchHubSessionId('c', chats, chats, ['a', 'c'])).toBe('c')
  })

  it('falls back to the most recently used open tab when the picked one closed or was deleted', () => {
    expect(researchHubSessionId('b', chats, chats, ['a', 'c'])).toBe('a')
    expect(researchHubSessionId('deleted', chats, chats, ['deleted', 'c'])).toBe('c')
  })

  it('shows no chat once every tab is closed, and the old fallback before tabs existed', () => {
    expect(researchHubSessionId(undefined, chats, chats, [])).toBeUndefined()
    expect(researchHubSessionId(undefined, chats, chats, undefined)).toBe('b')
  })
})

describe('recently closed tabs per project', () => {
  it('remembers where a closed tab was, and puts it back there', () => {
    bindResearchHubChat(PROJECT, 'a')
    bindResearchHubChat(PROJECT, 'b')
    bindResearchHubChat(PROJECT, 'c')
    const entry = closeResearchHubChatTab(PROJECT, 'b', ['a', 'b', 'c'])
    expect(entry).toEqual({ sessionId: 'b', index: 1 })
    expect(researchHubClosedChatTabs(PROJECT)).toEqual([{ sessionId: 'b', index: 1 }])
    reopenResearchHubChatTab(PROJECT, entry!, ['a', 'c'])
    expect(researchHubChatTabList(PROJECT)).toEqual(['a', 'b', 'c'])
    expect(researchHubClosedChatTabs(PROJECT)).toEqual([])
  })

  it('keeps closed tabs across a reload, apart for each project', () => {
    bindResearchHubChat(PROJECT, 'a')
    bindResearchHubChat(OTHER, 'z')
    closeResearchHubChatTab(PROJECT, 'a', ['a'])
    closeResearchHubChatTab(OTHER, 'z', ['z'])
    expect(readResearchHubClosedChatTabs()).toEqual({
      [KEY]: [{ sessionId: 'a', index: 0 }],
      '["local","wt-2"]': [{ sessionId: 'z', index: 0 }]
    })
  })

  it('forgets a closed tab once the chat opens again or is deleted', () => {
    bindResearchHubChat(PROJECT, 'a')
    bindResearchHubChat(PROJECT, 'b')
    closeResearchHubChatTab(PROJECT, 'a', ['a', 'b'])
    closeResearchHubChatTab(PROJECT, 'b', ['b'])
    bindResearchHubChat(PROJECT, 'a')
    expect(researchHubClosedChatTabs(PROJECT)).toEqual([{ sessionId: 'b', index: 0 }])
    forgetResearchHubChatTab(PROJECT, 'b')
    expect(researchHubClosedChatTabs(PROJECT)).toEqual([])
  })

  it("follows another window's closed tabs", () => {
    followResearchHubChatTabsFromOtherWindows()
    localStorage.setItem(
      RESEARCH_HUB_CLOSED_CHAT_TABS_STORAGE_KEY,
      JSON.stringify({ [KEY]: [{ sessionId: 'x', index: 2 }] })
    )
    window.dispatchEvent(
      new StorageEvent('storage', { key: RESEARCH_HUB_CLOSED_CHAT_TABS_STORAGE_KEY })
    )
    expect(researchHubClosedChatTabs(PROJECT)).toEqual([{ sessionId: 'x', index: 2 }])
  })
})
