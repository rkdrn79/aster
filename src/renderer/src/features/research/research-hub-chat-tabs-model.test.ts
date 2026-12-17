import { describe, expect, it } from 'vitest'
import {
  closeResearchHubChatTabIn,
  cycleResearchHubChatTab,
  lastClosedResearchHubChatTab,
  liveResearchHubChatTabs,
  MAX_RESEARCH_HUB_CHAT_TABS,
  MAX_RESEARCH_HUB_CLOSED_CHAT_TABS,
  moveResearchHubChatTabIn,
  parseResearchHubChatTabs,
  parseResearchHubClosedChatTabs,
  reopenResearchHubChatTabIn,
  withClosedResearchHubChatTab,
  withoutClosedResearchHubChatTab,
  withResearchHubChatTab,
  type ResearchHubClosedChatTabs
} from './research-hub-chat-tabs-model'

describe('opening a chat tab', () => {
  it('adds a new chat at the end and keeps a chat that is already open where it is', () => {
    const one = withResearchHubChatTab([], 'a')
    const two = withResearchHubChatTab(one, 'b')
    expect(two).toEqual(['a', 'b'])
    expect(withResearchHubChatTab(two, 'a')).toBe(two)
  })

  it('lets the leftmost tab go once a project holds the most tabs it keeps', () => {
    const full = Array.from({ length: MAX_RESEARCH_HUB_CHAT_TABS }, (_, index) => `s${index}`)
    const next = withResearchHubChatTab(full, 'new')
    expect(next).toHaveLength(MAX_RESEARCH_HUB_CHAT_TABS)
    expect(next[0]).toBe('s1')
    expect(next.at(-1)).toBe('new')
  })
})

describe('closing a chat tab', () => {
  it('shows the tab to the right of the shown one it closed, else the one to its left', () => {
    expect(closeResearchHubChatTabIn(['a', 'b', 'c'], 'b', 'b')).toEqual({
      list: ['a', 'c'],
      shown: 'c'
    })
    expect(closeResearchHubChatTabIn(['a', 'b', 'c'], 'c', 'c')).toEqual({
      list: ['a', 'b'],
      shown: 'b'
    })
  })

  it('keeps the shown chat when another tab closes, and shows none once the last one closes', () => {
    expect(closeResearchHubChatTabIn(['a', 'b'], 'a', 'b')).toEqual({ list: ['b'], shown: 'b' })
    expect(closeResearchHubChatTabIn(['a'], 'a', 'a')).toEqual({ list: [], shown: null })
  })

  it('leaves the strip alone for a chat with no tab', () => {
    const list = ['a']
    expect(closeResearchHubChatTabIn(list, 'zz', 'a')).toEqual({ list, shown: 'a' })
  })
})

describe('reordering chat tabs', () => {
  it('moves a tab to the slot a drop points at, counted before it leaves its place', () => {
    const list = ['a', 'b', 'c', 'd']
    expect(moveResearchHubChatTabIn(list, 'a', 3)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveResearchHubChatTabIn(list, 'a', 4)).toEqual(['b', 'c', 'd', 'a'])
    expect(moveResearchHubChatTabIn(list, 'd', 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(moveResearchHubChatTabIn(list, 'c', 1)).toEqual(['a', 'c', 'b', 'd'])
  })

  it('treats a drop beside the dragged tab, or of an unknown chat, as no move', () => {
    const list = ['a', 'b', 'c']
    expect(moveResearchHubChatTabIn(list, 'b', 1)).toBe(list)
    expect(moveResearchHubChatTabIn(list, 'b', 2)).toBe(list)
    expect(moveResearchHubChatTabIn(list, 'zz', 0)).toBe(list)
    expect(moveResearchHubChatTabIn(list, 'a', 99)).toEqual(['b', 'c', 'a'])
  })
})

describe('the tabs that still have a chat', () => {
  it('drops the tab of a deleted chat and keeps the same list when none was deleted', () => {
    const list = ['a', 'b', 'c']
    expect(liveResearchHubChatTabs(list, new Set(['a', 'c']))).toEqual(['a', 'c'])
    expect(liveResearchHubChatTabs(list, new Set(['a', 'b', 'c', 'x']))).toBe(list)
  })
})

describe('cycling with ⌃Tab', () => {
  it('goes right with ⌃Tab and left with ⌃⇧Tab, wrapping at the ends', () => {
    const list = ['a', 'b', 'c']
    expect(cycleResearchHubChatTab(list, 'a', 1)).toBe('b')
    expect(cycleResearchHubChatTab(list, 'c', 1)).toBe('a')
    expect(cycleResearchHubChatTab(list, 'a', -1)).toBe('c')
    expect(cycleResearchHubChatTab(list, undefined, 1)).toBe('a')
    expect(cycleResearchHubChatTab(list, 'gone', -1)).toBe('c')
    expect(cycleResearchHubChatTab([], 'a', 1)).toBeNull()
  })
})

describe('saved tabs', () => {
  it('keeps well-formed strips and drops anything else', () => {
    expect(
      parseResearchHubChatTabs({
        '["local","wt-1"]': ['a', 'b', 'a', 3, ''],
        broken: 'a',
        '["local","wt-2"]': []
      })
    ).toEqual({ '["local","wt-1"]': ['a', 'b'], '["local","wt-2"]': [] })
    expect(parseResearchHubChatTabs(['a'])).toEqual({})
    expect(parseResearchHubChatTabs(null)).toEqual({})
  })
})

describe('recently closed tabs', () => {
  it('keeps the newest ones, moving a chat closed again to the top', () => {
    let stack: ResearchHubClosedChatTabs = []
    for (let index = 0; index < MAX_RESEARCH_HUB_CLOSED_CHAT_TABS + 2; index += 1) {
      stack = withClosedResearchHubChatTab(stack, { sessionId: `s${index}`, index })
    }
    expect(stack).toHaveLength(MAX_RESEARCH_HUB_CLOSED_CHAT_TABS)
    expect(stack[0].sessionId).toBe('s2')
    stack = withClosedResearchHubChatTab(stack, { sessionId: 's5', index: 0 })
    expect(stack.at(-1)).toEqual({ sessionId: 's5', index: 0 })
    expect(stack.filter((entry) => entry.sessionId === 's5')).toHaveLength(1)
    expect(withoutClosedResearchHubChatTab(stack, 's5')).not.toContainEqual(
      expect.objectContaining({ sessionId: 's5' })
    )
    expect(withoutClosedResearchHubChatTab(stack, 'never')).toBe(stack)
  })

  it('puts a closed tab back at its place, or at the end of a shorter strip', () => {
    expect(reopenResearchHubChatTabIn(['a', 'c'], { sessionId: 'b', index: 1 })).toEqual([
      'a',
      'b',
      'c'
    ])
    expect(reopenResearchHubChatTabIn(['a'], { sessionId: 'z', index: 5 })).toEqual(['a', 'z'])
    const list = ['a', 'b']
    expect(reopenResearchHubChatTabIn(list, { sessionId: 'b', index: 0 })).toBe(list)
  })

  it('reopens the newest closed chat not open again; a tab only hidden needs its chat', () => {
    const stack = [
      { sessionId: 'old', index: 0 },
      { sessionId: 'hidden-gone', index: 1, hidden: true as const },
      { sessionId: 'closed', index: 2 },
      { sessionId: 'reopened', index: 3 }
    ]
    // A chat closed on its host is not live, and still opens again from its host.
    expect(
      lastClosedResearchHubChatTab(stack, new Set(['reopened']), new Set(['reopened']))
    ).toEqual({ sessionId: 'closed', index: 2 })
    expect(lastClosedResearchHubChatTab(stack.slice(0, 2), new Set(), new Set())).toEqual({
      sessionId: 'old',
      index: 0
    })
    expect(lastClosedResearchHubChatTab([stack[1]], new Set(), new Set())).toBeNull()
    expect(lastClosedResearchHubChatTab([stack[1]], new Set(['hidden-gone']), new Set())).toEqual(
      stack[1]
    )
  })

  it('keeps well-formed saved stacks and drops the rest', () => {
    expect(
      parseResearchHubClosedChatTabs({
        k: [{ sessionId: 'a', index: 1.7 }, { sessionId: '', index: 0 }, { index: 2 }, 'x', null],
        bad: 'a'
      })
    ).toEqual({ k: [{ sessionId: 'a', index: 1 }] })
  })

  it('keeps what a closed chat was called, and reads 1.4.1 entries without it', () => {
    expect(
      parseResearchHubClosedChatTabs({
        k: [
          { sessionId: 'old', index: 0 },
          {
            sessionId: 'named',
            index: 2,
            name: 'Seed sweep',
            renamed: true,
            agent: 'codex',
            at: 1700,
            hidden: false
          },
          { sessionId: 'sub', index: 1, hidden: true, name: '', renamed: true }
        ]
      })
    ).toEqual({
      k: [
        { sessionId: 'old', index: 0 },
        {
          sessionId: 'named',
          index: 2,
          name: 'Seed sweep',
          renamed: true,
          agent: 'codex',
          at: 1700
        },
        { sessionId: 'sub', index: 1, hidden: true }
      ]
    })
  })
})
