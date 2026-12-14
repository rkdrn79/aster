import { describe, expect, it } from 'vitest'
import { figureToolbarLayout, TOOLBAR_PRIORITY } from './research-figure-toolbar-layout'
import {
  LIST_FULL_MIN_WIDTH,
  figuresLayoutMode,
  type FiguresLayoutPrefs
} from './research-figures-layout-mode'
import { figureCanvasState, figureQuickActions } from './research-figure-quick-actions'
import {
  activeFigureSidePanelTab,
  figureSidePanelTabs,
  type FigureSidePanelTab
} from './research-figure-side-panel'

const prefs = (change: Partial<FiguresLayoutPrefs>): FiguresLayoutPrefs => ({
  layoutWidth: 1600,
  focus: false,
  sideOpen: true,
  drawerOpen: false,
  listOverride: null,
  ...change
})

describe('figuresLayoutMode', () => {
  it('shows the full list and the docked side panel in a wide layout', () => {
    expect(figuresLayoutMode(prefs({}))).toEqual({ list: 'full', side: 'docked', pill: false })
  })

  it('starts the list as a strip below 1100 px of layout, unless the user widened it', () => {
    expect(figuresLayoutMode(prefs({ layoutWidth: 1000 })).list).toBe('strip')
    expect(figuresLayoutMode(prefs({ layoutWidth: 1000, listOverride: 'full' })).list).toBe('full')
  })

  it('turns the side panel into a closed drawer below 900 px of layout, with the pill instead', () => {
    expect(figuresLayoutMode(prefs({ layoutWidth: 800 }))).toEqual({
      list: 'strip',
      side: 'hidden',
      pill: true
    })
    expect(figuresLayoutMode(prefs({ layoutWidth: 800, drawerOpen: true })).side).toBe('drawer')
  })

  it('follows the layout it sits in, not the window: a narrow hub column is a strip and drawer', () => {
    const column = prefs({ layoutWidth: 290, listOverride: 'full' })
    expect(figuresLayoutMode(column)).toEqual({ list: 'strip', side: 'hidden', pill: true })
    expect(LIST_FULL_MIN_WIDTH).toBeGreaterThan(290)
  })

  it('keeps a chosen full list once the layout has room for it', () => {
    expect(
      figuresLayoutMode(prefs({ layoutWidth: LIST_FULL_MIN_WIDTH, listOverride: 'full' })).list
    ).toBe('full')
    expect(
      figuresLayoutMode(prefs({ layoutWidth: LIST_FULL_MIN_WIDTH - 1, listOverride: 'full' })).list
    ).toBe('strip')
  })

  it('folds both panes in focus mode', () => {
    expect(figuresLayoutMode(prefs({ focus: true, listOverride: 'full' }))).toEqual({
      list: 'strip',
      side: 'hidden',
      pill: true
    })
  })
})

describe('figureToolbarLayout', () => {
  it('keeps everything when there is room', () => {
    const layout = figureToolbarLayout(1400)
    expect(layout.overflow).toEqual([])
    expect([...layout.visible]).toEqual([...TOOLBAR_PRIORITY])
  })

  it('folds the least important controls first and never Export', () => {
    const layout = figureToolbarLayout(560)
    expect(layout.visible.has('export')).toBe(true)
    expect(layout.visible.has('save')).toBe(true)
    expect(layout.overflow.at(-1)).toBe('parts')
    expect(layout.overflow).toContain('colors')
    // Folding follows priority: nothing visible ranks below something folded (Export aside).
    const ranks = TOOLBAR_PRIORITY.filter((slot) => slot !== 'export')
    const firstFolded = ranks.findIndex((slot) => !layout.visible.has(slot))
    expect(ranks.slice(firstFolded).every((slot) => !layout.visible.has(slot))).toBe(true)
  })

  it('keeps Export even when nothing else fits', () => {
    const layout = figureToolbarLayout(140)
    expect([...layout.visible]).toEqual(['export'])
    expect(layout.overflow).toHaveLength(TOOLBAR_PRIORITY.length - 1)
  })
})

describe('figure quick actions', () => {
  it('reads the canvas: none, empty page, sketch, or a drawing', () => {
    expect(figureCanvasState(null)).toBe('none')
    expect(figureCanvasState([{ id: 'figure-page', type: 'frame' }])).toBe('empty')
    expect(
      figureCanvasState([
        { id: 'figure-page', type: 'frame' },
        { id: 'p', type: 'image', customData: { asterPhoto: {} } }
      ])
    ).toBe('drawn')
    expect(figureCanvasState([{ id: 'f', type: 'freedraw' }])).toBe('sketch')
    expect(figureCanvasState([{ id: 'i', type: 'image' }])).toBe('sketch')
  })

  it('offers two actions that fit and disables the rest with a reason', () => {
    const none = figureQuickActions('none')
    expect(none.primary.map((action) => action.id)).toEqual(['draw-method', 'plot'])
    expect(none.more.find((action) => action.id === 'clean-up')?.disabledReason).toBe(
      'Open a figure first.'
    )
    const sketch = figureQuickActions('sketch')
    expect(sketch.primary.map((action) => action.id)).toEqual(['sketch', 'clean-up'])
    expect(sketch.primary.every((action) => action.disabledReason === null)).toBe(true)
    expect(figureQuickActions('drawn').more.find((a) => a.id === 'sketch')?.disabledReason).toMatch(
      /sketch/
    )
  })

  it('with a plot open, offers the plot actions and keeps the canvas ones for diagrams', () => {
    const plot = figureQuickActions('plot')
    expect(plot.primary.map((action) => action.id)).toEqual(['plot-dist', 'plot'])
    expect(plot.primary.every((action) => action.disabledReason === null)).toBe(true)
    for (const id of ['clean-up', 'sketch', 'recreate']) {
      expect(plot.more.find((action) => action.id === id)?.disabledReason).toMatch(
        /a plot is edited/
      )
    }
    expect(plot.more.find((action) => action.id === 'draw-method')?.disabledReason).toBeNull()
    expect(figureQuickActions('none').more.map((action) => action.id)).toContain('plot-dist')
  })
})

describe('figure side panel tabs', () => {
  const history: FigureSidePanelTab = {
    id: 'history',
    label: 'History',
    order: 20,
    render: () => null
  }

  it('shows Agent, Parts and History, with placeholders until a track registers', () => {
    const tabs = figureSidePanelTabs({})
    expect(tabs.map((tab) => tab.id)).toEqual(['agent', 'parts', 'history'])
    expect(tabs.every((tab) => tab.render === null)).toBe(true)
    const registered = figureSidePanelTabs({ history })
    expect(registered.find((tab) => tab.id === 'history')?.render).toBe(history.render)
  })

  it('falls back to Agent when the remembered tab is gone', () => {
    const tabs = figureSidePanelTabs({})
    expect(activeFigureSidePanelTab(tabs, 'history')).toBe('history')
    expect(activeFigureSidePanelTab(tabs, 'gone')).toBe('agent')
  })
})
