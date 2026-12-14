import type { AsterPanelKind } from '../../../../shared/aster-panel-link'

export type ResearchPanelKind = AsterPanelKind

/** What the person asked for: a panel kind and, optionally, the object it shows. */
export type ResearchPanelRequest = { kind: ResearchPanelKind; target?: string | null }

export type ResearchPanel = {
  id: string
  kind: ResearchPanelKind
  target: string | null
  /** Bumped when a link asks for the panel again, so it re-applies its target. */
  revision: number
}

/** One column of the dock: its panels as tabs, the shown one, and its share of the width. */
export type ResearchPanelColumn = {
  id: string
  panelIds: string[]
  activeId: string
  weight: number
}

export type ResearchPanelDockLayout = {
  panels: Record<string, ResearchPanel>
  columns: ResearchPanelColumn[]
  /** The column the person used last; new panels open there as a tab. */
  focusedColumnId: string | null
  /** The dock's width beside the chat in px; null follows the default. */
  width: number | null
}

export const EMPTY_RESEARCH_PANEL_DOCK: ResearchPanelDockLayout = {
  panels: {},
  columns: [],
  focusedColumnId: null,
  width: null
}

export const MAX_RESEARCH_PANEL_COLUMNS = 3
const MAX_PANELS = 12
const MIN_WEIGHT = 0.15
const MAX_TARGET_LENGTH = 512

type IdFactory = (prefix: string) => string

/** Terminals are one panel per terminal; every other page has one panel that follows its target. */
export function researchPanelAllowsMany(kind: ResearchPanelKind): boolean {
  return kind === 'terminal'
}

export function normalizeResearchPanelTarget(target: string | null | undefined): string | null {
  const trimmed = target?.trim().slice(0, MAX_TARGET_LENGTH)
  return trimmed ? trimmed : null
}

function matchingPanel(
  layout: ResearchPanelDockLayout,
  kind: ResearchPanelKind,
  target: string | null
): ResearchPanel | undefined {
  return Object.values(layout.panels).find(
    (panel) =>
      panel.kind === kind &&
      (!researchPanelAllowsMany(kind) || target === null || panel.target === target)
  )
}

export function researchPanelColumnOf(
  layout: ResearchPanelDockLayout,
  panelId: string
): ResearchPanelColumn | undefined {
  return layout.columns.find((column) => column.panelIds.includes(panelId))
}

/** The panels on screen: the shown tab of every column. */
export function visibleResearchPanelIds(layout: ResearchPanelDockLayout): string[] {
  return layout.columns.map((column) => column.activeId)
}

function withActive(
  layout: ResearchPanelDockLayout,
  panelId: string,
  panels: Record<string, ResearchPanel> = layout.panels
): ResearchPanelDockLayout {
  const column = researchPanelColumnOf(layout, panelId)
  if (!column) {
    return layout
  }
  return {
    ...layout,
    panels,
    columns: layout.columns.map((entry) =>
      entry.id === column.id ? { ...entry, activeId: panelId } : entry
    ),
    focusedColumnId: column.id
  }
}

/**
 * Opens a panel, or shows the one already open for it (retargeted when the request names another
 * object). New panels join the focused column as a tab, or a new column with `placement: 'side'`.
 */
export function openResearchPanelInLayout(
  layout: ResearchPanelDockLayout,
  request: ResearchPanelRequest,
  createId: IdFactory,
  placement: 'tab' | 'side' = 'tab'
): { layout: ResearchPanelDockLayout; id: string } {
  const target = normalizeResearchPanelTarget(request.target)
  const existing = matchingPanel(layout, request.kind, target)
  if (existing) {
    const panel: ResearchPanel = {
      ...existing,
      target: target ?? existing.target,
      revision: target === null ? existing.revision : existing.revision + 1
    }
    return {
      layout: withActive(layout, existing.id, { ...layout.panels, [existing.id]: panel }),
      id: existing.id
    }
  }
  let base = layout
  if (Object.keys(base.panels).length >= MAX_PANELS) {
    // Why: the oldest hidden tab gives way, so a long session cannot pile up mounted pages.
    const hidden = base.columns.flatMap((column) =>
      column.panelIds.filter((id) => id !== column.activeId)
    )
    if (hidden[0]) {
      base = closeResearchPanelInLayout(base, hidden[0])
    }
  }
  const id = createId(request.kind)
  const panel: ResearchPanel = { id, kind: request.kind, target, revision: 0 }
  const panels = { ...base.panels, [id]: panel }
  const focused =
    base.columns.find((column) => column.id === base.focusedColumnId) ?? base.columns.at(-1)
  if (!focused || (placement === 'side' && base.columns.length < MAX_RESEARCH_PANEL_COLUMNS)) {
    const column: ResearchPanelColumn = {
      id: createId('column'),
      panelIds: [id],
      activeId: id,
      weight: 1
    }
    return {
      layout: { ...base, panels, columns: [...base.columns, column], focusedColumnId: column.id },
      id
    }
  }
  return {
    layout: {
      ...base,
      panels,
      columns: base.columns.map((column) =>
        column.id === focused.id
          ? { ...column, panelIds: [...column.panelIds, id], activeId: id }
          : column
      ),
      focusedColumnId: focused.id
    },
    id
  }
}

export function closeResearchPanelInLayout(
  layout: ResearchPanelDockLayout,
  panelId: string
): ResearchPanelDockLayout {
  const column = researchPanelColumnOf(layout, panelId)
  if (!column) {
    return layout
  }
  const panels = { ...layout.panels }
  delete panels[panelId]
  const index = column.panelIds.indexOf(panelId)
  const remaining = column.panelIds.filter((id) => id !== panelId)
  if (remaining.length === 0) {
    const columns = layout.columns.filter((entry) => entry.id !== column.id)
    const position = layout.columns.indexOf(column)
    const neighbour = columns[Math.min(position, columns.length - 1)]
    return {
      ...layout,
      panels,
      columns,
      focusedColumnId:
        layout.focusedColumnId === column.id ? (neighbour?.id ?? null) : layout.focusedColumnId
    }
  }
  const activeId =
    column.activeId === panelId ? remaining[Math.min(index, remaining.length - 1)] : column.activeId
  return {
    ...layout,
    panels,
    columns: layout.columns.map((entry) =>
      entry.id === column.id ? { ...entry, panelIds: remaining, activeId } : entry
    )
  }
}

export function activateResearchPanelInLayout(
  layout: ResearchPanelDockLayout,
  panelId: string
): ResearchPanelDockLayout {
  return withActive(layout, panelId)
}

/** Moves a tab out into its own column to the right of the one it was in. */
export function moveResearchPanelToNewColumnInLayout(
  layout: ResearchPanelDockLayout,
  panelId: string,
  createId: IdFactory
): ResearchPanelDockLayout {
  const column = researchPanelColumnOf(layout, panelId)
  if (
    !column ||
    column.panelIds.length < 2 ||
    layout.columns.length >= MAX_RESEARCH_PANEL_COLUMNS
  ) {
    return layout
  }
  const remaining = column.panelIds.filter((id) => id !== panelId)
  const index = column.panelIds.indexOf(panelId)
  const source: ResearchPanelColumn = {
    ...column,
    panelIds: remaining,
    activeId:
      column.activeId === panelId
        ? remaining[Math.min(index, remaining.length - 1)]
        : column.activeId
  }
  const created: ResearchPanelColumn = {
    id: createId('column'),
    panelIds: [panelId],
    activeId: panelId,
    weight: column.weight
  }
  const columns = layout.columns.flatMap((entry) =>
    entry.id === column.id ? [source, created] : [entry]
  )
  return { ...layout, columns, focusedColumnId: created.id }
}

/** Moves a tab into the column beside it, merging two columns back into tabs. */
export function moveResearchPanelToNeighbourInLayout(
  layout: ResearchPanelDockLayout,
  panelId: string,
  direction: -1 | 1
): ResearchPanelDockLayout {
  const column = researchPanelColumnOf(layout, panelId)
  const position = column ? layout.columns.indexOf(column) : -1
  const neighbour = layout.columns[position + direction]
  if (!column || !neighbour) {
    return layout
  }
  const removed = closeResearchPanelInLayout(layout, panelId)
  return {
    ...removed,
    panels: layout.panels,
    columns: removed.columns.map((entry) =>
      entry.id === neighbour.id
        ? { ...entry, panelIds: [...entry.panelIds, panelId], activeId: panelId }
        : entry
    ),
    focusedColumnId: neighbour.id
  }
}

/** New column weights, each held to a sensible minimum share and normalised to sum to the count. */
export function resizeResearchPanelColumnsInLayout(
  layout: ResearchPanelDockLayout,
  weights: readonly number[]
): ResearchPanelDockLayout {
  if (
    weights.length !== layout.columns.length ||
    weights.some((weight) => !Number.isFinite(weight))
  ) {
    return layout
  }
  const clamped = weights.map((weight) => Math.max(MIN_WEIGHT, weight))
  const total = clamped.reduce((sum, weight) => sum + weight, 0)
  return {
    ...layout,
    columns: layout.columns.map((column, index) => ({
      ...column,
      weight: (clamped[index] * layout.columns.length) / total
    }))
  }
}

export function setResearchPanelDockWidthInLayout(
  layout: ResearchPanelDockLayout,
  width: number | null
): ResearchPanelDockLayout {
  return {
    ...layout,
    width: width !== null && Number.isFinite(width) && width > 0 ? Math.round(width) : null
  }
}
