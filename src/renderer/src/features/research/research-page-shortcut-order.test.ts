import { describe, expect, it } from 'vitest'
import {
  RESEARCH_PAGE_SHORTCUTS,
  researchPageShortcutKeys,
  researchPageShortcutTarget
} from './research-page-shortcut-order'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  hideResearchSpace,
  moveResearchItem
} from './research-sidebar-order'
import { RESEARCH_SPACES } from './research-sidebar-tree'

describe('research page shortcut order', () => {
  it('follows the tree: Chat, Experiments, Writing, Figures, Rebuttal, Library, Terminal', () => {
    expect(RESEARCH_PAGE_SHORTCUTS).toEqual([
      'chat',
      'experiments',
      'writing',
      'figures',
      'rebuttal',
      'library',
      'terminal'
    ])
    expect(RESEARCH_PAGE_SHORTCUTS.slice(2)).toEqual([...RESEARCH_SPACES])
  })

  it('maps the number keys one to seven, and nothing past them', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((index) => researchPageShortcutTarget(index))).toEqual([
      'chat',
      'experiments',
      'writing',
      'figures',
      'rebuttal',
      'library',
      'terminal'
    ])
    expect(researchPageShortcutTarget(7)).toBeNull()
    expect(researchPageShortcutTarget(8)).toBeNull()
    expect(researchPageShortcutTarget(-1)).toBeNull()
  })

  it("writes the chord with the page's own digit", () => {
    const chord = (target: Parameters<typeof researchPageShortcutKeys>[0]) =>
      researchPageShortcutKeys(target)
    expect(chord('chat')).toMatch(/1$/)
    expect(chord('writing')).toMatch(/3$/)
    expect(chord('terminal')).toMatch(/7$/)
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
    expect(researchPageShortcutKeys('terminal', undefined, moved)).toMatch(/7$/)
  })

  it('skips hidden spaces: later rows move up a number and the hidden one has none', () => {
    const hidden = hideResearchSpace(DEFAULT_RESEARCH_SIDEBAR_ORDER, 'figures')
    expect(researchPageShortcutKeys('figures', undefined, hidden)).toBeNull()
    expect(researchPageShortcutKeys('rebuttal', undefined, hidden)).toMatch(/4$/)
    expect(researchPageShortcutKeys('terminal', undefined, hidden)).toMatch(/6$/)
    expect(researchPageShortcutTarget(5, hidden)).toBe('terminal')
    expect(researchPageShortcutTarget(6, hidden)).toBeNull()
  })
})
