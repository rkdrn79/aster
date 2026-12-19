import { useSyncExternalStore } from 'react'
import { isResearchExperimentsShown } from '../../../../shared/research/research-experiments-shown'
import {
  RESEARCH_WINDOW_PAGES,
  type ResearchWindowPage
} from '../../../../shared/research-page-window'
import { isWindowVisible } from '@/lib/window-visibility-interval'
import { useAppStore } from '@/store'
import { useResearchActiveProject } from './research-home-projects'
import type { ResearchPanelKind } from './research-panel-dock-layout'
import { RESEARCH_PANEL_MENU_KINDS } from './research-panel-kinds'
import { useResearchPanelDock } from './research-panel-dock-store'
import { experimentsTreeId } from './research-sidebar-tree-ids'
import { researchSidebarTreeOpen, useResearchSidebarTreeState } from './research-sidebar-tree-state'
import {
  RUN_PANEL_KINDS,
  researchDockShowsRuns,
  researchExperimentsInView
} from './research-experiments-view-gate'

// The hooks behind the gate in research-experiments-view-gate.ts, and the Experiments entries a
// Settings switch takes out of menus.

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}

/** Whether this window is on screen; a hidden or minimized one reads false. */
export function useWindowVisible(): boolean {
  return useSyncExternalStore(subscribeVisibility, isWindowVisible, () => true)
}

/** The + Panel menu's kinds; without Experiments and the notebook when Settings hides them. */
export function researchPanelMenuKinds(showExperiments: boolean): readonly ResearchPanelKind[] {
  return showExperiments
    ? RESEARCH_PANEL_MENU_KINDS
    : RESEARCH_PANEL_MENU_KINDS.filter((kind) => !RUN_PANEL_KINDS.has(kind))
}

/** A project window's sections; without Experiments when Settings hides them. */
export function researchWindowPagesShown(showExperiments: boolean): readonly ResearchWindowPage[] {
  return showExperiments
    ? RESEARCH_WINDOW_PAGES
    : RESEARCH_WINDOW_PAGES.filter((page) => page !== 'research-experiments')
}

export function useResearchExperimentsShown(): boolean {
  return useAppStore((state) => isResearchExperimentsShown(state.settings))
}

/** Whether the person is looking at the open project's Experiments right now. */
export function useResearchExperimentsInView(): boolean {
  const shown = useResearchExperimentsShown()
  const windowVisible = useWindowVisible()
  const { project } = useResearchActiveProject()
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  // Why this key: the panel dock and the sidebar folds are both kept per project, else workspace.
  const projectKey = project?.key ?? activeWorktreeId
  const panelOpen = useResearchPanelDock((state) =>
    projectKey ? researchDockShowsRuns(state.layouts[projectKey]) : false
  )
  const listExpanded = useResearchSidebarTreeState((state) =>
    projectKey
      ? researchSidebarTreeOpen(state.overrides, experimentsTreeId(projectKey), false)
      : false
  )
  return researchExperimentsInView({ shown, windowVisible, panelOpen, listExpanded })
}
