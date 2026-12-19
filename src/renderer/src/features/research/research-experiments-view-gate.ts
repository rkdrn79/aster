import type { ResearchPanelDockLayout, ResearchPanelKind } from './research-panel-dock-layout'

// Why a gate: on a project with thousands of Runs, every catalog read and per-Run check costs the
// host real work, and the reads ran around the clock whether anyone looked or not. Runs are read
// only while the person looks at them: an Experiments or notebook panel is showing (a Run opens
// inside one), or the sidebar's Experiments list is unfolded, in a window on screen, with
// Settings › Research › Show Experiments on.

/** The panels that show Runs: the Experiments page and an Experiment's notebook. */
export const RUN_PANEL_KINDS: ReadonlySet<ResearchPanelKind> = new Set(['runs', 'experiment'])

/** Whether a dock that is not folded away shows an Experiments or notebook panel in a column. */
export function researchDockShowsRuns(layout: ResearchPanelDockLayout | undefined): boolean {
  if (!layout || layout.collapsed) {
    return false
  }
  return layout.columns.some((column) => {
    const kind = layout.panels[column.activeId]?.kind
    return kind !== undefined && RUN_PANEL_KINDS.has(kind)
  })
}

export type ResearchExperimentsViewState = {
  /** Settings › Research › Show Experiments. */
  shown: boolean
  windowVisible: boolean
  panelOpen: boolean
  listExpanded: boolean
}

export function researchExperimentsInView(state: ResearchExperimentsViewState): boolean {
  return state.shown && state.windowVisible && (state.panelOpen || state.listExpanded)
}
