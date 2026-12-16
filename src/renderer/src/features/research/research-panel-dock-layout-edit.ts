import {
  activateResearchPanelInLayout,
  closeResearchPanelInLayout,
  MAX_RESEARCH_PANEL_COLUMNS,
  openResearchPanelInLayout,
  researchPanelColumnOf,
  resizeResearchPanelColumnsInLayout,
  type ResearchPanel,
  type ResearchPanelColumn,
  type ResearchPanelDockLayout,
  type ResearchPanelOpenResult,
  type ResearchPanelRequest
} from './research-panel-dock-layout'

type IdFactory = (prefix: string) => string

// Moving and closing several tabs at once: what a drag, a right-click menu or a double click on
// the gap between columns does to the dock. The basic open, close and move live beside the types.

/**
 * Moves a tab to `index` among the panels of `columnId` (counted without the moved tab), in its own
 * column or another one. A column left with no tab goes away. The moved tab becomes the shown one.
 */
export function moveResearchPanelInLayout(
  layout: ResearchPanelDockLayout,
  panelId: string,
  columnId: string,
  index: number
): ResearchPanelDockLayout {
  const source = researchPanelColumnOf(layout, panelId)
  const target = layout.columns.find((column) => column.id === columnId)
  if (!source || !target) {
    return layout
  }
  const others = target.panelIds.filter((id) => id !== panelId)
  const slot = Math.max(0, Math.min(index, others.length))
  if (source.id === target.id) {
    const reordered = [...others.slice(0, slot), panelId, ...others.slice(slot)]
    return reordered.every((id, position) => id === source.panelIds[position])
      ? layout
      : {
          ...layout,
          columns: layout.columns.map((column) =>
            column.id === source.id ? { ...column, panelIds: reordered } : column
          )
        }
  }
  const sourceRemaining = source.panelIds.filter((id) => id !== panelId)
  const sourceIndex = source.panelIds.indexOf(panelId)
  const columns = layout.columns.flatMap((column): ResearchPanelColumn[] => {
    if (column.id === target.id) {
      return [
        {
          ...column,
          panelIds: [...others.slice(0, slot), panelId, ...others.slice(slot)],
          activeId: panelId
        }
      ]
    }
    if (column.id === source.id) {
      return sourceRemaining.length === 0
        ? []
        : [
            {
              ...column,
              panelIds: sourceRemaining,
              activeId:
                column.activeId === panelId
                  ? sourceRemaining[Math.min(sourceIndex, sourceRemaining.length - 1)]
                  : column.activeId
            }
          ]
    }
    return [column]
  })
  return { ...layout, columns, focusedColumnId: target.id }
}

/**
 * Moves a tab into a new column on one side of `beside` (a drop on a column's edge). Refused when
 * the dock would pass its column limit once the tab has left its own column.
 */
export function moveResearchPanelBesideColumnInLayout(
  layout: ResearchPanelDockLayout,
  panelId: string,
  beside: string,
  side: 'before' | 'after',
  createId: IdFactory
): ResearchPanelDockLayout {
  const source = researchPanelColumnOf(layout, panelId)
  const reference = layout.columns.find((column) => column.id === beside)
  if (!source || !reference) {
    return layout
  }
  const sourceEmptied = source.panelIds.length === 1
  if (sourceEmptied && source.id === reference.id) {
    return layout
  }
  const remainingColumns = layout.columns.length - (sourceEmptied ? 1 : 0)
  if (remainingColumns >= MAX_RESEARCH_PANEL_COLUMNS) {
    return layout
  }
  const created: ResearchPanelColumn = {
    id: createId('column'),
    panelIds: [panelId],
    activeId: panelId,
    weight: reference.weight
  }
  const remaining = source.panelIds.filter((id) => id !== panelId)
  const sourceIndex = source.panelIds.indexOf(panelId)
  const shrunk: ResearchPanelColumn | null = sourceEmptied
    ? null
    : {
        ...source,
        panelIds: remaining,
        activeId:
          source.activeId === panelId
            ? remaining[Math.min(sourceIndex, remaining.length - 1)]
            : source.activeId
      }
  const columns = layout.columns.flatMap((column): ResearchPanelColumn[] => {
    const entry = column.id === source.id ? shrunk : column
    const kept = entry ? [entry] : []
    if (column.id !== reference.id) {
      return kept
    }
    return side === 'before' ? [created, ...kept] : [...kept, created]
  })
  return { ...layout, columns, focusedColumnId: created.id }
}

const KEEP_NONE: ReadonlySet<string> = new Set()

/** Closes every tab of the panel's column but the panel itself (and those in `keep`). */
export function closeOtherResearchPanelsInLayout(
  layout: ResearchPanelDockLayout,
  panelId: string,
  keep: ReadonlySet<string> = KEEP_NONE
): ResearchPanelDockLayout {
  const column = researchPanelColumnOf(layout, panelId)
  if (!column) {
    return layout
  }
  const closed = closeResearchPanelsInLayout(
    layout,
    column.panelIds.filter((id) => id !== panelId && !keep.has(id))
  )
  return activateResearchPanelInLayout(closed, panelId)
}

/** Closes the tabs after the panel's own in its column (but those in `keep`). */
export function closeResearchPanelsToTheRightInLayout(
  layout: ResearchPanelDockLayout,
  panelId: string,
  keep: ReadonlySet<string> = KEEP_NONE
): ResearchPanelDockLayout {
  const column = researchPanelColumnOf(layout, panelId)
  if (!column) {
    return layout
  }
  const after = column.panelIds
    .slice(column.panelIds.indexOf(panelId) + 1)
    .filter((id) => !keep.has(id))
  const closed = closeResearchPanelsInLayout(layout, after)
  // Why: the shown tab may have been one of those; the one that stays takes its place.
  return after.includes(column.activeId) ? activateResearchPanelInLayout(closed, panelId) : closed
}

export function closeResearchPanelsInLayout(
  layout: ResearchPanelDockLayout,
  panelIds: readonly string[]
): ResearchPanelDockLayout {
  return panelIds.reduce((next, id) => closeResearchPanelInLayout(next, id), layout)
}

/** The columns' weights back to an even share. */
export function evenResearchPanelColumnsInLayout(
  layout: ResearchPanelDockLayout
): ResearchPanelDockLayout {
  return resizeResearchPanelColumnsInLayout(
    layout,
    layout.columns.map(() => 1)
  )
}

/**
 * Opens a closed panel again where it sat: at its old index when its column is still there, in a
 * column of its own when its column went with it and there is room, else as a tab of the focused
 * column. A full dock makes room the way a new panel does.
 */
export function reopenResearchPanelInLayout(
  layout: ResearchPanelDockLayout,
  closed: ResearchPanelRequest & { columnId: string; index: number },
  createId: IdFactory,
  canEvict?: (panel: ResearchPanel) => boolean
): ResearchPanelOpenResult {
  const columnKept = layout.columns.some((column) => column.id === closed.columnId)
  const placement =
    !columnKept && layout.columns.length < MAX_RESEARCH_PANEL_COLUMNS ? 'side' : 'tab'
  const opened = openResearchPanelInLayout(
    layout,
    { kind: closed.kind, target: closed.target },
    createId,
    placement,
    canEvict
  )
  if (opened.id === null || !columnKept) {
    return opened
  }
  return {
    layout: moveResearchPanelInLayout(opened.layout, opened.id, closed.columnId, closed.index),
    id: opened.id
  }
}

/** The tab `step` places from a panel in its column, wrapping around; null when it is alone. */
export function researchPanelTabBeside(
  layout: ResearchPanelDockLayout,
  panelId: string,
  step: 1 | -1
): string | null {
  const column = researchPanelColumnOf(layout, panelId)
  if (!column || column.panelIds.length < 2) {
    return null
  }
  const index = column.panelIds.indexOf(panelId)
  const count = column.panelIds.length
  return column.panelIds[(index + step + count) % count]
}
