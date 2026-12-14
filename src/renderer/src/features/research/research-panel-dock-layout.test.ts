import { describe, expect, it } from 'vitest'
import {
  closeResearchPanelInLayout,
  EMPTY_RESEARCH_PANEL_DOCK,
  MAX_RESEARCH_PANEL_COLUMNS,
  moveResearchPanelToNeighbourInLayout,
  moveResearchPanelToNewColumnInLayout,
  openResearchPanelInLayout,
  resizeResearchPanelColumnsInLayout,
  visibleResearchPanelIds,
  type ResearchPanelDockLayout,
  type ResearchPanelRequest
} from './research-panel-dock-layout'
import { parseResearchPanelDockLayout } from './research-panel-dock-layout-parse'

function ids(): (prefix: string) => string {
  let next = 0
  return (prefix) => `${prefix}-${++next}`
}

function openAll(requests: readonly (ResearchPanelRequest & { placement?: 'tab' | 'side' })[]): {
  layout: ResearchPanelDockLayout
  opened: string[]
} {
  const createId = ids()
  let layout = EMPTY_RESEARCH_PANEL_DOCK
  const opened: string[] = []
  for (const { placement, ...request } of requests) {
    const result = openResearchPanelInLayout(layout, request, createId, placement)
    layout = result.layout
    opened.push(result.id)
  }
  return { layout, opened }
}

describe('openResearchPanelInLayout', () => {
  it('opens panels as tabs of the focused column, or beside it on request', () => {
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures' },
      { kind: 'runs', placement: 'side' }
    ])
    expect(layout.columns.map((column) => column.panelIds)).toEqual([
      [opened[0], opened[1]],
      [opened[2]]
    ])
    expect(visibleResearchPanelIds(layout)).toEqual([opened[1], opened[2]])
    expect(layout.focusedColumnId).toBe(layout.columns[1].id)
  })

  it('shows and retargets the panel already open for a page instead of adding one', () => {
    const { layout, opened } = openAll([
      { kind: 'figures', target: 'encoder' },
      { kind: 'manuscript' },
      { kind: 'figures', target: 'decoder' }
    ])
    expect(opened[2]).toBe(opened[0])
    expect(Object.keys(layout.panels)).toHaveLength(2)
    expect(layout.panels[opened[0]]).toMatchObject({ target: 'decoder', revision: 1 })
    expect(layout.columns[0].activeId).toBe(opened[0])
  })

  it('keeps the target when a page is reopened without one', () => {
    const { layout, opened } = openAll([
      { kind: 'library', target: 'paper-1' },
      { kind: 'library' }
    ])
    expect(layout.panels[opened[0]]).toMatchObject({ target: 'paper-1', revision: 0 })
  })

  it('opens one panel per terminal', () => {
    const { layout, opened } = openAll([
      { kind: 'terminal', target: 'tab-a' },
      { kind: 'terminal', target: 'tab-b' },
      { kind: 'terminal', target: 'tab-a' },
      { kind: 'terminal' }
    ])
    expect(new Set(opened).size).toBe(2)
    expect(opened[2]).toBe(opened[0])
    expect(opened[3]).toBe(opened[0])
    expect(Object.keys(layout.panels)).toHaveLength(2)
  })

  it('stops adding columns at the maximum', () => {
    const { layout } = openAll([
      { kind: 'manuscript', placement: 'side' },
      { kind: 'figures', placement: 'side' },
      { kind: 'runs', placement: 'side' },
      { kind: 'library', placement: 'side' }
    ])
    expect(layout.columns).toHaveLength(MAX_RESEARCH_PANEL_COLUMNS)
    expect(layout.columns.at(-1)?.panelIds).toHaveLength(2)
  })
})

describe('closeResearchPanelInLayout', () => {
  it('shows the neighbouring tab and drops an emptied column', () => {
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures' },
      { kind: 'runs' },
      { kind: 'files', placement: 'side' }
    ])
    const afterTab = closeResearchPanelInLayout(
      { ...layout, columns: [{ ...layout.columns[0], activeId: opened[1] }, layout.columns[1]] },
      opened[1]
    )
    expect(afterTab.columns[0]).toMatchObject({
      panelIds: [opened[0], opened[2]],
      activeId: opened[2]
    })
    expect(afterTab.panels[opened[1]]).toBeUndefined()
    const afterColumn = closeResearchPanelInLayout(afterTab, opened[3])
    expect(afterColumn.columns).toHaveLength(1)
    expect(afterColumn.focusedColumnId).toBe(afterColumn.columns[0].id)
    expect(closeResearchPanelInLayout(afterColumn, 'missing')).toBe(afterColumn)
  })
})

describe('moving panels between columns', () => {
  it('splits a tab out to the right and merges it back', () => {
    const createId = ids()
    let layout = EMPTY_RESEARCH_PANEL_DOCK
    const first = openResearchPanelInLayout(layout, { kind: 'manuscript' }, createId)
    const second = openResearchPanelInLayout(first.layout, { kind: 'figures' }, createId)
    layout = moveResearchPanelToNewColumnInLayout(second.layout, second.id, createId)
    expect(layout.columns.map((column) => column.panelIds)).toEqual([[first.id], [second.id]])
    expect(moveResearchPanelToNewColumnInLayout(layout, second.id, createId)).toBe(layout)
    layout = moveResearchPanelToNeighbourInLayout(layout, second.id, -1)
    expect(layout.columns.map((column) => column.panelIds)).toEqual([[first.id, second.id]])
    expect(layout.columns[0].activeId).toBe(second.id)
    expect(layout.panels[second.id]).toBeDefined()
  })
})

describe('resizeResearchPanelColumnsInLayout', () => {
  it('normalises weights and holds a minimum share', () => {
    const { layout } = openAll([{ kind: 'manuscript' }, { kind: 'figures', placement: 'side' }])
    const resized = resizeResearchPanelColumnsInLayout(layout, [3, 0])
    const weights = resized.columns.map((column) => column.weight)
    expect(weights.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(2)
    expect(weights[1]).toBeGreaterThan(0)
    expect(resizeResearchPanelColumnsInLayout(layout, [1])).toBe(layout)
  })
})

describe('parseResearchPanelDockLayout', () => {
  it('round-trips a saved layout without its revisions', () => {
    const { layout } = openAll([
      { kind: 'figures', target: 'encoder' },
      { kind: 'figures', target: 'decoder' },
      { kind: 'terminal', target: 'tab-a', placement: 'side' }
    ])
    const parsed = parseResearchPanelDockLayout(
      JSON.parse(JSON.stringify({ ...layout, width: 720 }))
    )
    expect(parsed.columns).toEqual(layout.columns)
    expect(parsed.width).toBe(720)
    expect(Object.values(parsed.panels).map((panel) => panel.revision)).toEqual([0, 0])
  })

  it('drops unknown kinds, duplicate pages, orphan ids and malformed values', () => {
    const parsed = parseResearchPanelDockLayout({
      panels: {
        a: { id: 'a', kind: 'figures' },
        b: { id: 'b', kind: 'figures' },
        c: { id: 'c', kind: 'settings' },
        d: { id: 'd', kind: 'runs', target: 42 }
      },
      columns: [
        { id: 'one', panelIds: ['a', 'b', 'c', 'zzz'], activeId: 'b', weight: -1 },
        { id: 'two', panelIds: ['d', 'a'] },
        { id: 'three', panelIds: [] },
        'junk'
      ],
      focusedColumnId: 'gone',
      width: 'wide'
    })
    expect(parsed.columns).toEqual([
      { id: 'one', panelIds: ['a'], activeId: 'a', weight: 1 },
      { id: 'two', panelIds: ['d'], activeId: 'd', weight: 1 }
    ])
    expect(parsed.panels.d).toEqual({ id: 'd', kind: 'runs', target: null, revision: 0 })
    expect(parsed.focusedColumnId).toBe('two')
    expect(parsed.width).toBeNull()
    expect(parseResearchPanelDockLayout('nope')).toEqual(EMPTY_RESEARCH_PANEL_DOCK)
  })
})
