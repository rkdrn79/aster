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
  /** The person folded the dock away: the chat takes the width, the panels stay as they are. */
  collapsed: boolean
}

export const EMPTY_RESEARCH_PANEL_DOCK: ResearchPanelDockLayout = {
  panels: {},
  columns: [],
  focusedColumnId: null,
  width: null,
  collapsed: false
}

export const MAX_RESEARCH_PANEL_COLUMNS = 3
export const MAX_RESEARCH_PANELS = 12
const MIN_WEIGHT = 0.15
const MAX_TARGET_LENGTH = 512

type IdFactory = (prefix: string) => string

/** Terminals and files are one panel each; every other page has one panel that follows its target. */
export function researchPanelAllowsMany(kind: ResearchPanelKind): boolean {
  return kind === 'terminal' || kind === 'editor'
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

/** True when the dock already shows this panel (the one of its kind, or the same file or terminal). */
export function researchPanelIsOpenInLayout(
  layout: ResearchPanelDockLayout,
  request: ResearchPanelRequest
): boolean {
  return (
    matchingPanel(layout, request.kind, normalizeResearchPanelTarget(request.target)) !== undefined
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
    focusedColumnId: column.id,
    // Why: a panel asked for (a link, ⌘K, the sidebar, a reopen) is meant to be seen.
    collapsed: false
  }
}

export type ResearchPanelOpenResult =
  | { layout: ResearchPanelDockLayout; id: string }
  /** The dock is full and every hidden tab that could give way has unsaved edits. */
  | { layout: ResearchPanelDockLayout; id: null; blockedBy: string }

const EVICT_ANY = (): boolean => true

/** The hidden tabs, first column first: the order in which they give way to a new panel. */
function hiddenResearchPanelIds(layout: ResearchPanelDockLayout): string[] {
  return layout.columns.flatMap((column) => column.panelIds.filter((id) => id !== column.activeId))
}

/**
 * Opens a panel, or shows the one already open for it (retargeted when the request names another
 * object). New panels join the focused column as a tab, or a new column with `placement: 'side'`.
 * A full dock closes its oldest hidden tab that `canEvict` lets go (never an unsaved file).
 */
export function openResearchPanelInLayout(
  layout: ResearchPanelDockLayout,
  request: ResearchPanelRequest,
  createId: IdFactory,
  placement: 'tab' | 'side' = 'tab',
  canEvict: (panel: ResearchPanel) => boolean = EVICT_ANY
): ResearchPanelOpenResult {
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
  if (Object.keys(base.panels).length >= MAX_RESEARCH_PANELS) {
    // Why: the oldest hidden tab gives way, so a long session cannot pile up mounted pages.
    const hidden = hiddenResearchPanelIds(base)
    const evicted = hidden.find((id) => canEvict(base.panels[id]))
    if (evicted) {
      base = closeResearchPanelInLayout(base, evicted)
    } else if (hidden[0]) {
      return { layout, id: null, blockedBy: hidden[0] }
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
      layout: {
        ...base,
        panels,
        columns: [...base.columns, column],
        focusedColumnId: column.id,
        collapsed: false
      },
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
      focusedColumnId: focused.id,
      collapsed: false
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
        layout.focusedColumnId === column.id ? (neighbour?.id ?? null) : layout.focusedColumnId,
      // Why: an empty dock has nothing to fold; the next panel opens unfolded.
      collapsed: columns.length > 0 && layout.collapsed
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

/** Folds the dock away or back; an empty dock stays unfolded. */
export function setResearchPanelDockCollapsedInLayout(
  layout: ResearchPanelDockLayout,
  collapsed: boolean
): ResearchPanelDockLayout {
  const next = collapsed && layout.columns.length > 0
  return next === layout.collapsed ? layout : { ...layout, collapsed: next }
}
