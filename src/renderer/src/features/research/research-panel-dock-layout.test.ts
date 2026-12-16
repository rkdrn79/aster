import { describe, expect, it } from 'vitest'
import {
  closeResearchPanelInLayout,
  EMPTY_RESEARCH_PANEL_DOCK,
  MAX_RESEARCH_PANEL_COLUMNS,
  moveResearchPanelToNeighbourInLayout,
  moveResearchPanelToNewColumnInLayout,
  openResearchPanelInLayout,
  resizeResearchPanelColumnsInLayout,
  setResearchPanelDockCollapsedInLayout,
  visibleResearchPanelIds,
  type ResearchPanelDockLayout,
  type ResearchPanelOpenResult,
  type ResearchPanelRequest
} from './research-panel-dock-layout'
import {
  closeOtherResearchPanelsInLayout,
  closeResearchPanelsToTheRightInLayout,
  evenResearchPanelColumnsInLayout,
  moveResearchPanelBesideColumnInLayout,
  moveResearchPanelInLayout,
  reopenResearchPanelInLayout,
  researchPanelTabBeside
} from './research-panel-dock-layout-edit'
import { parseResearchPanelDockLayout } from './research-panel-dock-layout-parse'

function ids(): (prefix: string) => string {
  let next = 0
  return (prefix) => `${prefix}-${++next}`
}

function openedId(result: ResearchPanelOpenResult): string {
  if (result.id === null) {
    throw new Error(`blocked by ${result.blockedBy}`)
  }
  return result.id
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
    opened.push(openedId(result))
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
    const [firstId, secondId] = [openedId(first), openedId(second)]
    layout = moveResearchPanelToNewColumnInLayout(second.layout, secondId, createId)
    expect(layout.columns.map((column) => column.panelIds)).toEqual([[firstId], [secondId]])
    expect(moveResearchPanelToNewColumnInLayout(layout, secondId, createId)).toBe(layout)
    layout = moveResearchPanelToNeighbourInLayout(layout, secondId, -1)
    expect(layout.columns.map((column) => column.panelIds)).toEqual([[firstId, secondId]])
    expect(layout.columns[0].activeId).toBe(secondId)
    expect(layout.panels[secondId]).toBeDefined()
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

describe('moving tabs by drag', () => {
  it('reorders tabs inside a column and leaves a no-op move alone', () => {
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures' },
      { kind: 'runs' }
    ])
    const column = layout.columns[0]
    const moved = moveResearchPanelInLayout(layout, opened[2], column.id, 0)
    expect(moved.columns[0].panelIds).toEqual([opened[2], opened[0], opened[1]])
    expect(moveResearchPanelInLayout(layout, opened[0], column.id, 0)).toBe(layout)
    expect(moveResearchPanelInLayout(layout, opened[0], column.id, 99).columns[0].panelIds).toEqual(
      [opened[1], opened[2], opened[0]]
    )
  })

  it('moves a tab to another column, shows it, and drops the column it empties', () => {
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures', placement: 'side' }
    ])
    const [left, right] = layout.columns
    const moved = moveResearchPanelInLayout(layout, opened[1], left.id, 1)
    expect(moved.columns).toHaveLength(1)
    expect(moved.columns[0].panelIds).toEqual([opened[0], opened[1]])
    expect(moved.columns[0].activeId).toBe(opened[1])
    expect(moved.focusedColumnId).toBe(left.id)
    expect(right.id).not.toBe(moved.columns[0].id)
  })

  it('makes a column beside another from a drop on its edge, within the column limit', () => {
    const createId = ids()
    const { layout, opened } = openAll([{ kind: 'manuscript' }, { kind: 'figures' }])
    const column = layout.columns[0]
    const before = moveResearchPanelBesideColumnInLayout(
      layout,
      opened[1],
      column.id,
      'before',
      createId
    )
    expect(before.columns.map((entry) => entry.panelIds)).toEqual([[opened[1]], [opened[0]]])
    expect(before.columns[0].activeId).toBe(opened[1])
    expect(before.focusedColumnId).toBe(before.columns[0].id)
    // A lone tab dropped on its own column's edge goes nowhere.
    expect(
      moveResearchPanelBesideColumnInLayout(
        before,
        opened[1],
        before.columns[0].id,
        'after',
        createId
      )
    ).toBe(before)
  })

  it('refuses a fourth column', () => {
    const createId = ids()
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures', placement: 'side' },
      { kind: 'runs', placement: 'side' },
      { kind: 'library' }
    ])
    expect(layout.columns).toHaveLength(MAX_RESEARCH_PANEL_COLUMNS)
    const last = layout.columns[2]
    expect(
      moveResearchPanelBesideColumnInLayout(
        layout,
        opened[3],
        layout.columns[0].id,
        'after',
        createId
      )
    ).toBe(layout)
    // Moving a lone tab frees its own column, so a column can still be made beside another.
    const lone = moveResearchPanelBesideColumnInLayout(
      layout,
      opened[0],
      last.id,
      'after',
      createId
    )
    expect(lone.columns.map((entry) => entry.panelIds)).toEqual([
      [opened[1]],
      [opened[2], opened[3]],
      [opened[0]]
    ])
  })
})

describe('closing several tabs', () => {
  it('closes the other tabs of the column, keeping and showing the one asked about', () => {
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures' },
      { kind: 'runs' }
    ])
    const closed = closeOtherResearchPanelsInLayout(layout, opened[0])
    expect(closed.columns[0].panelIds).toEqual([opened[0]])
    expect(closed.columns[0].activeId).toBe(opened[0])
    expect(Object.keys(closed.panels)).toEqual([opened[0]])
  })

  it('closes the tabs to the right and shows the one left of them when the shown one went', () => {
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures' },
      { kind: 'runs' }
    ])
    // The last tab is shown; closing everything right of the first leaves the first, shown.
    const closed = closeResearchPanelsToTheRightInLayout(layout, opened[0])
    expect(closed.columns[0].panelIds).toEqual([opened[0]])
    expect(closed.columns[0].activeId).toBe(opened[0])
    expect(closeResearchPanelsToTheRightInLayout(layout, opened[2])).toBe(layout)
  })
})

describe('evenResearchPanelColumnsInLayout', () => {
  it('returns every column to an even share', () => {
    const { layout } = openAll([{ kind: 'manuscript' }, { kind: 'figures', placement: 'side' }])
    const lopsided = resizeResearchPanelColumnsInLayout(layout, [3, 1])
    expect(lopsided.columns[0].weight).toBeGreaterThan(lopsided.columns[1].weight)
    expect(
      evenResearchPanelColumnsInLayout(lopsided).columns.map((column) => column.weight)
    ).toEqual([1, 1])
  })
})

describe('a full dock', () => {
  const terminals = (count: number): (ResearchPanelRequest & { placement?: 'tab' })[] =>
    Array.from({ length: count }, (_, index) => ({ kind: 'terminal', target: `t${index}` }))

  it('lets the oldest hidden tab that may go make room, skipping one that may not', () => {
    // Twelve tabs in one column: t0 (oldest, hidden) holds unsaved edits.
    const { layout, opened } = openAll(terminals(12))
    const result = openResearchPanelInLayout(
      layout,
      { kind: 'figures' },
      ids(),
      'tab',
      (panel) => panel.target !== 't0'
    )
    const after = result.layout
    expect(result.id).not.toBeNull()
    expect(after.panels[opened[0]]).toBeDefined()
    expect(after.panels[opened[1]]).toBeUndefined()
    expect(Object.keys(after.panels)).toHaveLength(12)
  })

  it('opens nothing and names the oldest hidden tab when none may go', () => {
    const { layout, opened } = openAll(terminals(12))
    const result = openResearchPanelInLayout(layout, { kind: 'figures' }, ids(), 'tab', () => false)
    expect(result).toEqual({ layout, id: null, blockedBy: opened[0] })
  })
})

describe('reopenResearchPanelInLayout', () => {
  it('puts a closed tab back at its index in its column', () => {
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures', target: 'encoder' },
      { kind: 'library' }
    ])
    const column = layout.columns[0]
    const closed = closeResearchPanelInLayout(layout, opened[1])
    const back = reopenResearchPanelInLayout(
      closed,
      { kind: 'figures', target: 'encoder', columnId: column.id, index: 1 },
      ids()
    )
    const reopened = openedId(back)
    expect(back.layout.columns[0].panelIds).toEqual([opened[0], reopened, opened[2]])
    expect(back.layout.columns[0].activeId).toBe(reopened)
    expect(back.layout.panels[reopened].target).toBe('encoder')
  })

  it('gives a tab whose column went with it a column of its own again', () => {
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures', placement: 'side' }
    ])
    const gone = layout.columns[1].id
    const closed = closeResearchPanelInLayout(layout, opened[1])
    const back = reopenResearchPanelInLayout(
      closed,
      { kind: 'figures', target: null, columnId: gone, index: 0 },
      ids()
    )
    expect(back.layout.columns).toHaveLength(2)
    expect(back.layout.columns[1].panelIds).toEqual([openedId(back)])
  })
})

describe('researchPanelTabBeside', () => {
  it('steps through a column, wrapping at both ends, and is null for a lone tab', () => {
    const { layout, opened } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures' },
      { kind: 'runs' }
    ])
    expect(researchPanelTabBeside(layout, opened[0], 1)).toBe(opened[1])
    expect(researchPanelTabBeside(layout, opened[0], -1)).toBe(opened[2])
    expect(researchPanelTabBeside(layout, opened[2], 1)).toBe(opened[0])
    const lone = openAll([{ kind: 'manuscript' }])
    expect(researchPanelTabBeside(lone.layout, lone.opened[0], 1)).toBeNull()
  })
})

describe('folding the dock', () => {
  it('folds and unfolds without touching columns, widths or shown tabs', () => {
    const { layout } = openAll([
      { kind: 'manuscript' },
      { kind: 'figures' },
      { kind: 'library', placement: 'side' }
    ])
    const sized = resizeResearchPanelColumnsInLayout(layout, [3, 1])
    const folded = setResearchPanelDockCollapsedInLayout(sized, true)
    expect(folded.collapsed).toBe(true)
    expect(folded.columns).toBe(sized.columns)
    expect(setResearchPanelDockCollapsedInLayout(folded, true)).toBe(folded)
    expect(setResearchPanelDockCollapsedInLayout(folded, false)).toEqual(sized)
    expect(setResearchPanelDockCollapsedInLayout(EMPTY_RESEARCH_PANEL_DOCK, true)).toBe(
      EMPTY_RESEARCH_PANEL_DOCK
    )
  })

  it('unfolds when a panel is asked for, new or open already', () => {
    const { layout, opened } = openAll([{ kind: 'manuscript' }, { kind: 'figures' }])
    const folded = setResearchPanelDockCollapsedInLayout(layout, true)
    const again = openResearchPanelInLayout(folded, { kind: 'manuscript' }, ids())
    expect(again.layout.collapsed).toBe(false)
    expect(again.layout.columns[0].activeId).toBe(opened[0])
    expect(openResearchPanelInLayout(folded, { kind: 'library' }, ids()).layout.collapsed).toBe(
      false
    )
  })

  it('forgets the fold once the last panel closes, and keeps it through a restart', () => {
    const { layout, opened } = openAll([{ kind: 'manuscript' }])
    const folded = setResearchPanelDockCollapsedInLayout(layout, true)
    expect(closeResearchPanelInLayout(folded, opened[0]).collapsed).toBe(false)
    expect(parseResearchPanelDockLayout(JSON.parse(JSON.stringify(folded))).collapsed).toBe(true)
    expect(
      parseResearchPanelDockLayout({ panels: {}, columns: [], collapsed: true }).collapsed
    ).toBe(false)
  })
})
