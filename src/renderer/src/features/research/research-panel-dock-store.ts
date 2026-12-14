import { create } from 'zustand'
import { useAppStore } from '@/store'
import { createBrowserUuid } from '@/lib/browser-uuid'
import { buildResearchHomeProjects, findResearchActiveProject } from './research-home-projects'
import {
  activateResearchPanelInLayout,
  closeResearchPanelInLayout,
  EMPTY_RESEARCH_PANEL_DOCK,
  moveResearchPanelToNeighbourInLayout,
  moveResearchPanelToNewColumnInLayout,
  openResearchPanelInLayout,
  resizeResearchPanelColumnsInLayout,
  setResearchPanelDockWidthInLayout,
  type ResearchPanelDockLayout,
  type ResearchPanelRequest
} from './research-panel-dock-layout'
import { parseResearchPanelDockLayout } from './research-panel-dock-layout-parse'

export const RESEARCH_PANEL_DOCK_STORAGE_KEY = 'aster.research-panel-dock.v1'
const MAX_PROJECTS = 100

type ResearchPanelDockState = {
  /** Each project's dock, keyed like the sidebar's per-project state. */
  layouts: Record<string, ResearchPanelDockLayout>
}

/** Saved docks; a project whose entry is malformed starts with an empty dock. */
export function readResearchPanelDockLayouts(): Record<string, ResearchPanelDockLayout> {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(RESEARCH_PANEL_DOCK_STORAGE_KEY) ?? '{}'
    )
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    const layouts: Record<string, ResearchPanelDockLayout> = {}
    for (const [projectKey, value] of Object.entries(parsed)) {
      layouts[projectKey] = parseResearchPanelDockLayout(value)
    }
    return layouts
  } catch {
    return {}
  }
}

function evictOldest(
  layouts: Record<string, ResearchPanelDockLayout>
): Record<string, ResearchPanelDockLayout> {
  const keys = Object.keys(layouts)
  return Object.fromEntries(
    keys.slice(Math.max(0, keys.length - MAX_PROJECTS)).map((key) => [key, layouts[key]] as const)
  )
}

function savedForm(layout: ResearchPanelDockLayout): string {
  // Why no revision: storage never keeps it, so it cannot tell a changed dock from an unchanged one.
  return JSON.stringify({
    ...layout,
    panels: Object.fromEntries(
      Object.entries(layout.panels).map(([id, panel]) => [id, { ...panel, revision: 0 }])
    )
  })
}

/**
 * Saves one project's dock over what storage holds now, so a project window or side that saved
 * another project's dock since this window loaded is not wiped; returns the merged docks.
 */
function persistLayout(
  known: Record<string, ResearchPanelDockLayout>,
  projectKey: string,
  layout: ResearchPanelDockLayout
): Record<string, ResearchPanelDockLayout> {
  const others = readResearchPanelDockLayouts()
  for (const [key, ours] of Object.entries(known)) {
    // Why keep ours when equal: the same object means a mounted dock is not re-applied needlessly.
    if (!(key in others) || savedForm(others[key]) === savedForm(ours)) {
      others[key] = ours
    }
  }
  delete others[projectKey]
  // Why last: the most recently changed project sits last and outlives eviction.
  const merged = evictOldest({ ...others, [projectKey]: layout })
  try {
    localStorage.setItem(RESEARCH_PANEL_DOCK_STORAGE_KEY, JSON.stringify(merged))
  } catch {
    // Why: a full storage only means the project reopens with the panels it had last saved.
  }
  return merged
}

export const useResearchPanelDock = create<ResearchPanelDockState>(() => ({
  layouts: readResearchPanelDockLayouts()
}))

/** The project the open workspace belongs to; the workspace itself when it has no project. */
export function currentResearchPanelProjectKey(): string | null {
  const state = useAppStore.getState()
  const { project } = findResearchActiveProject(
    buildResearchHomeProjects(state),
    state.activeWorktreeId,
    state.activeWorkspaceExecutionHostId
  )
  return project?.key ?? state.activeWorktreeId
}

export function researchPanelDockLayout(projectKey: string | null): ResearchPanelDockLayout {
  return projectKey
    ? (useResearchPanelDock.getState().layouts[projectKey] ?? EMPTY_RESEARCH_PANEL_DOCK)
    : EMPTY_RESEARCH_PANEL_DOCK
}

export function useResearchPanelDockLayout(projectKey: string | null): ResearchPanelDockLayout {
  return useResearchPanelDock((state) =>
    projectKey
      ? (state.layouts[projectKey] ?? EMPTY_RESEARCH_PANEL_DOCK)
      : EMPTY_RESEARCH_PANEL_DOCK
  )
}

function update(
  projectKey: string | null,
  change: (layout: ResearchPanelDockLayout) => ResearchPanelDockLayout
): void {
  if (!projectKey) {
    return
  }
  const { layouts } = useResearchPanelDock.getState()
  const current = layouts[projectKey] ?? EMPTY_RESEARCH_PANEL_DOCK
  const next = change(current)
  if (next === current) {
    return
  }
  useResearchPanelDock.setState({ layouts: persistLayout(layouts, projectKey, next) })
}

let followingOtherWindows = false

/** Another window's saved dock replaces this window's copy, so panels opened there show here. */
export function followResearchPanelDockFromOtherWindows(): void {
  if (followingOtherWindows || typeof window === 'undefined') {
    return
  }
  followingOtherWindows = true
  window.addEventListener('storage', (event) => {
    if (event.key === RESEARCH_PANEL_DOCK_STORAGE_KEY) {
      useResearchPanelDock.setState({ layouts: readResearchPanelDockLayouts() })
    }
  })
}

function createPanelId(prefix: string): string {
  return `${prefix}-${createBrowserUuid().slice(0, 8)}`
}

type DockOptions = { projectKey?: string | null }

function projectKeyFor(options: DockOptions | undefined): string | null {
  return options && 'projectKey' in options
    ? (options.projectKey ?? null)
    : currentResearchPanelProjectKey()
}

/**
 * Opens a panel in the project's dock, or shows the one already open for it. Only the person's
 * actions call this (the "+ panel" menu, a click on a panel link); the agent never opens panels.
 */
export function openResearchPanel(
  request: ResearchPanelRequest,
  options?: DockOptions & { placement?: 'tab' | 'side' }
): string | null {
  const projectKey = projectKeyFor(options)
  let opened: string | null = null
  update(projectKey, (layout) => {
    const result = openResearchPanelInLayout(layout, request, createPanelId, options?.placement)
    opened = result.id
    return result.layout
  })
  return opened
}

export function closeResearchPanel(id: string, options?: DockOptions): void {
  update(projectKeyFor(options), (layout) => closeResearchPanelInLayout(layout, id))
}

export function activateResearchPanel(id: string, options?: DockOptions): void {
  update(projectKeyFor(options), (layout) => activateResearchPanelInLayout(layout, id))
}

export function moveResearchPanelToNewColumn(id: string, options?: DockOptions): void {
  update(projectKeyFor(options), (layout) =>
    moveResearchPanelToNewColumnInLayout(layout, id, createPanelId)
  )
}

export function moveResearchPanelToNeighbour(
  id: string,
  direction: -1 | 1,
  options?: DockOptions
): void {
  update(projectKeyFor(options), (layout) =>
    moveResearchPanelToNeighbourInLayout(layout, id, direction)
  )
}

export function resizeResearchPanelColumns(
  weights: readonly number[],
  options?: DockOptions
): void {
  update(projectKeyFor(options), (layout) => resizeResearchPanelColumnsInLayout(layout, weights))
}

export function setResearchPanelDockWidth(width: number | null, options?: DockOptions): void {
  update(projectKeyFor(options), (layout) => setResearchPanelDockWidthInLayout(layout, width))
}
