import { describe, expect, it } from 'vitest'
import {
  RESEARCH_PAGE_SHORTCUTS,
  researchPageShortcutKeys,
  researchPageShortcutTarget
} from './research-page-shortcut-order'
import { RESEARCH_SPACES } from './research-sidebar-tree'

describe('research page shortcut order', () => {
  it('follows the tree: Chat, Experiments, Writing, Figures, Rebuttal, Library, Workbench', () => {
    expect(RESEARCH_PAGE_SHORTCUTS).toEqual([
      'chat',
      'experiments',
      'writing',
      'figures',
      'rebuttal',
      'library',
      'workbench'
    ])
    expect(RESEARCH_PAGE_SHORTCUTS.slice(2)).toEqual([...RESEARCH_SPACES])
  })

  it('maps the number keys one to seven, and nothing past them', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(researchPageShortcutTarget)).toEqual([
      'chat',
      'experiments',
      'writing',
      'figures',
      'rebuttal',
      'library',
      'workbench'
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
    expect(chord('workbench')).toMatch(/7$/)
    expect(chord('writing')?.slice(0, -1)).toBe(chord('chat')?.slice(0, -1))
  })

  it('writes no chord when the digit shortcut is switched off', () => {
    expect(researchPageShortcutKeys('writing', { 'workspace.selectByIndex': [] })).toBeNull()
  })
})
