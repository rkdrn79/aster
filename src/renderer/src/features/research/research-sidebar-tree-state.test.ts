// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_RESEARCH_SIDEBAR_ORDER,
  hideResearchSpace,
  moveResearchItem
} from './research-sidebar-order'
import {
  RESEARCH_SIDEBAR_TREE_STORAGE_KEY,
  RESEARCH_SIDEBAR_TREE_V1_STORAGE_KEY,
  parseResearchSidebarTreeOverrides,
  parseResearchSidebarTreeSaved,
  researchSidebarTreeOpen,
  setResearchSidebarTreeOpen,
  updateResearchSidebarOrder,
  useResearchSidebarTreeState
} from './research-sidebar-tree-state'

beforeEach(() => {
  localStorage.clear()
  useResearchSidebarTreeState.setState({ overrides: {}, order: DEFAULT_RESEARCH_SIDEBAR_ORDER })
})

function stored(): unknown {
  return JSON.parse(localStorage.getItem(RESEARCH_SIDEBAR_TREE_STORAGE_KEY) ?? 'null')
}

describe('research sidebar tree state', () => {
  it('keeps a fold across a reload and falls back to the default for the rest', () => {
    setResearchSidebarTreeOpen('project:a', false)
    setResearchSidebarTreeOpen('experiments:a', true)
    const reloaded = parseResearchSidebarTreeSaved(stored())?.overrides ?? {}
    expect(reloaded).toEqual({ 'project:a': false, 'experiments:a': true })
    expect(researchSidebarTreeOpen(reloaded, 'project:a', true)).toBe(false)
    expect(researchSidebarTreeOpen(reloaded, 'project:b', true)).toBe(true)
  })

  it('keeps what another window saved since this one loaded', () => {
    localStorage.setItem(
      RESEARCH_SIDEBAR_TREE_STORAGE_KEY,
      JSON.stringify({ version: 2, folds: { 'project:side': true }, order: null })
    )
    setResearchSidebarTreeOpen('project:a', false)
    expect(useResearchSidebarTreeState.getState().overrides).toEqual({
      'project:side': true,
      'project:a': false
    })
  })

  it('drops malformed entries and keeps the most recent ones within the cap', () => {
    expect(parseResearchSidebarTreeOverrides({ ok: true, bad: 'yes', '': true })).toEqual({
      ok: true
    })
    expect(parseResearchSidebarTreeOverrides('nope')).toEqual({})
    expect(parseResearchSidebarTreeOverrides([true])).toEqual({})
    for (let index = 0; index < 410; index += 1) {
      setResearchSidebarTreeOpen(`node:${index}`, true)
    }
    const kept = Object.keys(useResearchSidebarTreeState.getState().overrides)
    expect(kept).toHaveLength(400)
    expect(kept).toContain('node:409')
    expect(kept).not.toContain('node:0')
  })
})

describe('research sidebar order, saved with the folds', () => {
  it('saves a move in the v2 record, next to the folds, and a fold keeps the order', () => {
    setResearchSidebarTreeOpen('project:a', false)
    const changed = updateResearchSidebarOrder(
      (order) => moveResearchItem(order, 'library', 'top')?.order ?? null
    )
    expect(changed).toBe(true)
    setResearchSidebarTreeOpen('project:b', true)
    expect(stored()).toMatchObject({ version: 2 })
    const saved = parseResearchSidebarTreeSaved(stored())
    expect(saved?.overrides).toEqual({ 'project:a': false, 'project:b': true })
    expect(saved?.order.items[0]).toBe('library')
    expect(useResearchSidebarTreeState.getState().order.items[0]).toBe('library')
  })

  it('leaves everything alone when the change says there is nothing to do', () => {
    expect(updateResearchSidebarOrder(() => null)).toBe(false)
    expect(localStorage.getItem(RESEARCH_SIDEBAR_TREE_STORAGE_KEY)).toBeNull()
  })

  it("applies a change to what storage holds now, so another window's move is kept", () => {
    updateResearchSidebarOrder((order) => hideResearchSpace(order, 'terminal'))
    // Another window moved a project after this window loaded.
    localStorage.setItem(
      RESEARCH_SIDEBAR_TREE_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        folds: {},
        order: { projects: ['b', 'a'], items: DEFAULT_RESEARCH_SIDEBAR_ORDER.items, hidden: [] }
      })
    )
    updateResearchSidebarOrder((order) => hideResearchSpace(order, 'library'))
    expect(useResearchSidebarTreeState.getState().order).toMatchObject({
      projects: ['b', 'a'],
      hidden: ['library']
    })
  })

  it('migrates v1: the first move carries its folds over and starts from the default order', () => {
    localStorage.setItem(
      RESEARCH_SIDEBAR_TREE_V1_STORAGE_KEY,
      JSON.stringify({ 'project:a': false, 'chats:a': false })
    )
    useResearchSidebarTreeState.setState({
      overrides: { 'project:a': false, 'chats:a': false }
    })
    updateResearchSidebarOrder((order) => moveResearchItem(order, 'terminal', 'top')?.order ?? null)
    const saved = parseResearchSidebarTreeSaved(stored())
    expect(saved?.overrides).toEqual({ 'project:a': false, 'chats:a': false })
    expect(saved?.order.items[0]).toBe('terminal')
  })

  it('reads the v1 folds when v2 has not been written yet, and leaves v1 as it was', () => {
    localStorage.setItem(
      RESEARCH_SIDEBAR_TREE_V1_STORAGE_KEY,
      JSON.stringify({ 'project:a': false, 'chats:a': false })
    )
    setResearchSidebarTreeOpen('experiments:a', true)
    expect(stored()).toMatchObject({
      version: 2,
      folds: { 'project:a': false, 'chats:a': false, 'experiments:a': true },
      order: DEFAULT_RESEARCH_SIDEBAR_ORDER
    })
    expect(JSON.parse(localStorage.getItem(RESEARCH_SIDEBAR_TREE_V1_STORAGE_KEY) ?? '{}')).toEqual({
      'project:a': false,
      'chats:a': false
    })
  })

  it('prefers v2 over v1, and repairs a damaged v2 record', () => {
    localStorage.setItem(RESEARCH_SIDEBAR_TREE_V1_STORAGE_KEY, JSON.stringify({ 'old:node': true }))
    localStorage.setItem(
      RESEARCH_SIDEBAR_TREE_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        folds: { 'new:node': true },
        order: { projects: ['x'], items: ['library'], hidden: ['writing', 'chat'] }
      })
    )
    setResearchSidebarTreeOpen('another:node', true)
    const saved = parseResearchSidebarTreeSaved(stored())
    expect(saved?.overrides).toEqual({ 'new:node': true, 'another:node': true })
    expect(saved?.order.items[0]).toBe('library')
    expect(saved?.order.items).toHaveLength(7)
    expect(saved?.order.hidden).toEqual(['writing'])

    expect(parseResearchSidebarTreeSaved({ version: 3 })).toBeNull()
    expect(parseResearchSidebarTreeSaved('x')).toBeNull()
    expect(parseResearchSidebarTreeSaved(null)).toBeNull()
  })
})
