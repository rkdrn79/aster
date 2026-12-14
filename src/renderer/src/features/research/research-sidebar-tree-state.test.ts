// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  RESEARCH_SIDEBAR_TREE_STORAGE_KEY,
  parseResearchSidebarTreeOverrides,
  researchSidebarTreeOpen,
  setResearchSidebarTreeOpen,
  useResearchSidebarTreeState
} from './research-sidebar-tree-state'

beforeEach(() => {
  localStorage.clear()
  useResearchSidebarTreeState.setState({ overrides: {} })
})

describe('research sidebar tree state', () => {
  it('keeps a fold across a reload and falls back to the default for the rest', () => {
    setResearchSidebarTreeOpen('project:a', false)
    setResearchSidebarTreeOpen('experiments:a', true)
    const saved: unknown = JSON.parse(
      localStorage.getItem(RESEARCH_SIDEBAR_TREE_STORAGE_KEY) ?? '{}'
    )
    const reloaded = parseResearchSidebarTreeOverrides(saved)
    expect(reloaded).toEqual({ 'project:a': false, 'experiments:a': true })
    expect(researchSidebarTreeOpen(reloaded, 'project:a', true)).toBe(false)
    expect(researchSidebarTreeOpen(reloaded, 'project:b', true)).toBe(true)
  })

  it('keeps what another window saved since this one loaded', () => {
    localStorage.setItem(
      RESEARCH_SIDEBAR_TREE_STORAGE_KEY,
      JSON.stringify({ 'project:side': true })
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
