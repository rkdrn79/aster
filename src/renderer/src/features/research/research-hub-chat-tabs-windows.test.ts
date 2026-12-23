// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  bindResearchHubChat,
  hydrateResearchHubChat,
  useResearchHubChat
} from './research-hub-chat'
import {
  closeResearchHubChatTab,
  moveResearchHubChatTab,
  RESEARCH_HUB_CHAT_TABS_STORAGE_KEY,
  researchHubChatTabList,
  useResearchHubChatTabs
} from './research-hub-chat-tabs'
import { keepUndrawnResearchHubChatTabs } from './research-hub-chat-tabs-model'
import { markResearchWindowSide, markResearchWindowSurface } from './research-window-surface'

// The same project in the main window and in a window of its own: one strip of open chats, which
// the main window owns. A project window draws from a copy of the tabs that can lag behind, so
// what it does to the strip never drops a chat it does not draw yet, and the chat it shows is its
// own pick, not the main window's.

const PROJECT = { hostId: 'local', workspaceId: 'wt-1' }
const KEY = '["local","wt-1"]'

/** Another window saving the strip, before its storage event reached this one. */
function savedElsewhere(list: string[]): void {
  localStorage.setItem(RESEARCH_HUB_CHAT_TABS_STORAGE_KEY, JSON.stringify({ [KEY]: list }))
}

beforeEach(() => {
  localStorage.clear()
  useResearchHubChat.setState({ sessions: {} })
  useResearchHubChatTabs.setState({ tabs: {}, closed: {} })
})

describe('keeping the tabs a window does not draw', () => {
  it('puts each undrawn tab back in its slot', () => {
    expect(keepUndrawnResearchHubChatTabs(['a', 'n', 'b', 'c'], ['b', 'a', 'c'])).toEqual([
      'b',
      'n',
      'a',
      'c'
    ])
    expect(keepUndrawnResearchHubChatTabs(['n', 'a'], ['a'])).toEqual(['n', 'a'])
    expect(keepUndrawnResearchHubChatTabs(['a', 'b', 'n'], ['b', 'a'])).toEqual(['b', 'a', 'n'])
    const drawn = ['a', 'b']
    expect(keepUndrawnResearchHubChatTabs(['a', 'b'], drawn)).toBe(drawn)
  })
})

describe('the main window, which owns the tabs', () => {
  it('applies a change to the strip another window just saved, not to its older copy', () => {
    useResearchHubChatTabs.setState({ tabs: { [KEY]: ['a', 'b'] } })
    savedElsewhere(['a', 'b', 'n'])
    bindResearchHubChat(PROJECT, 'c')
    expect(researchHubChatTabList(PROJECT)).toEqual(['a', 'b', 'n', 'c'])
  })

  it('drops the tabs of chats that are gone when it closes one', () => {
    savedElsewhere(['a', 'gone', 'b'])
    closeResearchHubChatTab(PROJECT, 'a', ['a', 'b'])
    expect(researchHubChatTabList(PROJECT)).toEqual(['b'])
  })
})

describe('a project window of the same project', () => {
  beforeEach(() => {
    markResearchWindowSurface({ page: 'research-chats', workspaceId: 'wt-1', hostId: 'local' })
    markResearchWindowSide(null)
  })

  it('closing a tab there leaves a chat the main window just opened', () => {
    // The main window opened "n"; this window's copy of the tabs does not list it yet.
    savedElsewhere(['a', 'b', 'n'])
    closeResearchHubChatTab(PROJECT, 'a', ['a', 'b'])
    expect(researchHubChatTabList(PROJECT)).toEqual(['b', 'n'])
  })

  it('moving a tab there keeps the tabs it does not draw', () => {
    savedElsewhere(['a', 'b', 'n'])
    moveResearchHubChatTab(PROJECT, 'b', 0, ['a', 'b'])
    expect(researchHubChatTabList(PROJECT)).toEqual(['b', 'a', 'n'])
  })

  it("shows its own pick of chat, starting from the main window's, and leaves the main window's alone", () => {
    localStorage.setItem('aster.research-hub-chat.v1', JSON.stringify({ [KEY]: 'a' }))
    hydrateResearchHubChat()
    expect(useResearchHubChat.getState().sessions[KEY]).toBe('a')

    bindResearchHubChat(PROJECT, 'b')
    expect(useResearchHubChat.getState().sessions[KEY]).toBe('b')
    expect(JSON.parse(localStorage.getItem('aster.research-hub-chat.v1') ?? '{}')[KEY]).toBe('a')
    hydrateResearchHubChat()
    expect(useResearchHubChat.getState().sessions[KEY]).toBe('b')
  })
})
