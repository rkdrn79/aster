import { create } from 'zustand'

/** The drag type of a dock tab, so only tabs (not files or chat tabs) drop into the dock. */
export const RESEARCH_PANEL_TAB_DRAG_TYPE = 'application/x-aster-panel-tab'

/** Where the dragged tab would land: a slot among a column's other tabs. */
export type ResearchPanelTabSlot = { columnId: string; slot: number }

type ResearchPanelTabDrag = {
  /** The panel being dragged; null when no tab is. */
  panelId: string | null
  over: ResearchPanelTabSlot | null
}

export const useResearchPanelTabDrag = create<ResearchPanelTabDrag>(() => ({
  panelId: null,
  over: null
}))

export function startResearchPanelTabDrag(panelId: string): void {
  useResearchPanelTabDrag.setState({ panelId, over: null })
}

export function overResearchPanelTabSlot(over: ResearchPanelTabSlot | null): void {
  useResearchPanelTabDrag.setState((state) => {
    const same = state.over?.columnId === over?.columnId && state.over?.slot === over?.slot
    return same ? state : { over }
  })
}

export function endResearchPanelTabDrag(): void {
  useResearchPanelTabDrag.setState({ panelId: null, over: null })
}

/** Whether a drag carries a dock tab (its data is unreadable until the drop, but its types are not). */
export function carriesResearchPanelTab(event: Pick<DragEvent, 'dataTransfer'>): boolean {
  return event.dataTransfer?.types.includes(RESEARCH_PANEL_TAB_DRAG_TYPE) === true
}
