import { describe, expect, it } from 'vitest'
import {
  RESEARCH_PAGE_SHORTCUTS,
  researchPageShortcutKeys,
  researchPageShortcutTarget
} from './research-page-shortcut-order'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  hideResearchSpace,
  moveResearchItem,
  parseResearchSidebarOrder
} from './research-sidebar-order'
import { RESEARCH_SPACES } from './research-sidebar-tree'

describe('research page shortcut order', () => {
  it('follows the tree: Chat, Experiments, Writing, Figures, Rebuttal, Library', () => {
    expect(RESEARCH_PAGE_SHORTCUTS).toEqual([
      'chat',
      'experiments',
      'writing',
      'figures',
      'rebuttal',
      'library'
    ])
    expect(RESEARCH_PAGE_SHORTCUTS.slice(2)).toEqual([...RESEARCH_SPACES])
  })

  it('maps the number keys one to six, and nothing past them now Terminal is gone', () => {
    expect([0, 1, 2, 3, 4, 5].map((index) => researchPageShortcutTarget(index))).toEqual([
      'chat',
      'experiments',
      'writing',
      'figures',
      'rebuttal',
      'library'
    ])
    expect(researchPageShortcutTarget(6)).toBeNull()
    expect(researchPageShortcutTarget(7)).toBeNull()
    expect(researchPageShortcutTarget(8)).toBeNull()
    expect(researchPageShortcutTarget(-1)).toBeNull()
  })

  it("writes the chord with the page's own digit", () => {
    const chord = (target: Parameters<typeof researchPageShortcutKeys>[0]) =>
      researchPageShortcutKeys(target)
    expect(chord('chat')).toMatch(/1$/)
    expect(chord('writing')).toMatch(/3$/)
    expect(chord('library')).toMatch(/6$/)
    expect(chord('writing')?.slice(0, -1)).toBe(chord('chat')?.slice(0, -1))
  })

  it('writes no chord when the digit shortcut is switched off', () => {
    expect(researchPageShortcutKeys('writing', { 'workspace.selectByIndex': [] })).toBeNull()
  })

  it('numbers the rows in the order the person arranged them', () => {
    const moved = moveResearchItem(DEFAULT_RESEARCH_SIDEBAR_ORDER, 'library', 'top')!.order
    expect([0, 1, 2].map((index) => researchPageShortcutTarget(index, moved))).toEqual([
      'library',
      'chat',
      'experiments'
    ])
    expect(researchPageShortcutKeys('library', undefined, moved)).toMatch(/1$/)
    expect(researchPageShortcutKeys('chat', undefined, moved)).toMatch(/2$/)
    expect(researchPageShortcutKeys('rebuttal', undefined, moved)).toMatch(/6$/)
  })

  it('skips hidden spaces: later rows move up a number and the hidden one has none', () => {
    const hidden = hideResearchSpace(DEFAULT_RESEARCH_SIDEBAR_ORDER, 'figures')
    expect(researchPageShortcutKeys('figures', undefined, hidden)).toBeNull()
    expect(researchPageShortcutKeys('rebuttal', undefined, hidden)).toMatch(/4$/)
    expect(researchPageShortcutKeys('library', undefined, hidden)).toMatch(/5$/)
    expect(researchPageShortcutTarget(4, hidden)).toBe('library')
    expect(researchPageShortcutTarget(5, hidden)).toBeNull()
  })

  it('numbers a 1.4.2 order that still names Terminal as if it never had it', () => {
    const saved = parseResearchSidebarOrder({
      items: ['chat', 'terminal', 'experiments', 'writing', 'figures', 'rebuttal', 'library']
    })
    expect(researchPageShortcutKeys('experiments', undefined, saved)).toMatch(/2$/)
    expect(researchPageShortcutTarget(5, saved)).toBe('library')
    expect(researchPageShortcutTarget(6, saved)).toBeNull()
  })
})
