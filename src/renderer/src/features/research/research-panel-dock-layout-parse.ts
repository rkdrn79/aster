import { isAsterPanelKind } from '../../../../shared/aster-panel-link'
import {
  EMPTY_RESEARCH_PANEL_DOCK,
  MAX_RESEARCH_PANEL_COLUMNS,
  normalizeResearchPanelTarget,
  researchPanelAllowsMany,
  type ResearchPanel,
  type ResearchPanelColumn,
  type ResearchPanelDockLayout
} from './research-panel-dock-layout'

function parsePanel(value: unknown): ResearchPanel | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const id: unknown = Reflect.get(value, 'id')
  const kind: unknown = Reflect.get(value, 'kind')
  const target: unknown = Reflect.get(value, 'target')
  if (typeof id !== 'string' || !id || !isAsterPanelKind(kind)) {
    return null
  }
  return {
    id,
    kind,
    target: typeof target === 'string' ? normalizeResearchPanelTarget(target) : null,
    revision: 0
  }
}

/** A layout read back from storage; anything malformed is dropped rather than trusted. */
export function parseResearchPanelDockLayout(value: unknown): ResearchPanelDockLayout {
  if (!value || typeof value !== 'object') {
    return EMPTY_RESEARCH_PANEL_DOCK
  }
  const rawPanels: unknown = Reflect.get(value, 'panels')
  const rawColumns: unknown = Reflect.get(value, 'columns')
  const rawFocused: unknown = Reflect.get(value, 'focusedColumnId')
  const rawWidth: unknown = Reflect.get(value, 'width')
  const rawCollapsed: unknown = Reflect.get(value, 'collapsed')
  const known: Record<string, ResearchPanel> = {}
  if (rawPanels && typeof rawPanels === 'object') {
    for (const entry of Object.values(rawPanels)) {
      const panel = parsePanel(entry)
      if (panel) {
        known[panel.id] = panel
      }
    }
  }
  const placed = new Set<string>()
  const kinds = new Set<string>()
  const columns: ResearchPanelColumn[] = []
  for (const entry of Array.isArray(rawColumns) ? rawColumns : []) {
    if (!entry || typeof entry !== 'object' || columns.length >= MAX_RESEARCH_PANEL_COLUMNS) {
      continue
    }
    const id: unknown = Reflect.get(entry, 'id')
    const ids: unknown = Reflect.get(entry, 'panelIds')
    const active: unknown = Reflect.get(entry, 'activeId')
    const weight: unknown = Reflect.get(entry, 'weight')
    const panelIds = (Array.isArray(ids) ? ids : []).filter((panelId): panelId is string => {
      const panel = typeof panelId === 'string' ? known[panelId] : undefined
      if (!panel || placed.has(panel.id)) {
        return false
      }
      // Why: a page has one panel; a duplicate from a hand-edited store would show it twice.
      const identity = researchPanelAllowsMany(panel.kind)
        ? `${panel.kind}:${panel.target}`
        : panel.kind
      if (kinds.has(identity)) {
        return false
      }
      kinds.add(identity)
      placed.add(panel.id)
      return true
    })
    if (typeof id !== 'string' || !id || panelIds.length === 0) {
      continue
    }
    columns.push({
      id,
      panelIds,
      activeId: typeof active === 'string' && panelIds.includes(active) ? active : panelIds[0],
      weight: typeof weight === 'number' && Number.isFinite(weight) && weight > 0 ? weight : 1
    })
  }
  const panels: Record<string, ResearchPanel> = {}
  for (const id of placed) {
    panels[id] = known[id]
  }
  const width =
    typeof rawWidth === 'number' && Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : null
  return {
    panels,
    columns,
    focusedColumnId:
      typeof rawFocused === 'string' && columns.some((column) => column.id === rawFocused)
        ? rawFocused
        : (columns.at(-1)?.id ?? null),
    width,
    collapsed: rawCollapsed === true && columns.length > 0
  }
}
