import type { ResearchPanelDockLayout } from './research-panel-dock-layout'
import { closeResearchPanelsInLayout } from './research-panel-dock-layout-edit'
import { parseResearchPanelDockLayout } from './research-panel-dock-layout-parse'
import { researchEditorFileOfId } from './research-editor-file-id'
import { researchWindowSurfaceTarget, isResearchPopOutWindow } from './research-window-surface'

// Where each window keeps its panel docks. The main window (and its sides) keep one dock per
// project; a project window keeps its own, so folding or rearranging panels in one window leaves
// the other alone.

export const RESEARCH_PANEL_DOCK_STORAGE_KEY = 'aster.research-panel-dock.v1'
/** Project windows' docks, each entry keyed by its window (its workspace) and project. */
export const RESEARCH_WINDOW_PANEL_DOCK_STORAGE_KEY = 'aster.research-window-panel-dock.v1'
const MAX_PROJECTS = 100

export type ResearchPanelDockLayouts = Record<string, ResearchPanelDockLayout>

function readRecord(storageKey: string): ResearchPanelDockLayouts {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    const layouts: ResearchPanelDockLayouts = {}
    for (const [key, value] of Object.entries(parsed)) {
      layouts[key] = parseResearchPanelDockLayout(value)
    }
    return layouts
  } catch {
    return {}
  }
}

function writeRecord(storageKey: string, layouts: ResearchPanelDockLayouts): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(layouts))
  } catch {
    // Why: a full storage only means the project reopens with the panels it had last saved.
  }
}

/**
 * This project window's prefix for its entries; null in the main window or a side. Why the
 * workspace alone: its id names its repo, and the same window is opened with or without a host.
 */
function windowEntryPrefix(): string | null {
  const target = researchWindowSurfaceTarget()
  return target && isResearchPopOutWindow() ? `${JSON.stringify(target.workspaceId)}|` : null
}

/** Whether this window keeps docks of its own, apart from the main window's. */
export function researchPanelDockIsWindowOwn(): boolean {
  return windowEntryPrefix() !== null
}

function evictOldest(layouts: ResearchPanelDockLayouts): ResearchPanelDockLayouts {
  const keys = Object.keys(layouts)
  return Object.fromEntries(
    keys.slice(Math.max(0, keys.length - MAX_PROJECTS)).map((key) => [key, layouts[key]] as const)
  )
}

/**
 * The main window's dock as a project window first shows it. Terminals are shared, and a file's
 * panel opens the file again here; a diff's panel stays behind, as only that window holds the diff.
 */
export function researchPanelDockForNewWindow(
  layout: ResearchPanelDockLayout
): ResearchPanelDockLayout {
  const mainOnly = Object.values(layout.panels)
    .filter(
      (panel) => panel.kind === 'editor' && (!panel.target || !researchEditorFileOfId(panel.target))
    )
    .map((panel) => panel.id)
  return mainOnly.length > 0 ? closeResearchPanelsInLayout(layout, mainOnly) : layout
}

/**
 * Saved docks; a project whose entry is malformed starts with an empty dock. A project window
 * reads its own, and a project it never changed starts as the main window's dock for it.
 */
export function readResearchPanelDockLayouts(): ResearchPanelDockLayouts {
  const main = readRecord(RESEARCH_PANEL_DOCK_STORAGE_KEY)
  const prefix = windowEntryPrefix()
  if (prefix === null) {
    return main
  }
  const layouts: ResearchPanelDockLayouts = {}
  for (const [projectKey, layout] of Object.entries(main)) {
    layouts[projectKey] = researchPanelDockForNewWindow(layout)
  }
  for (const [key, layout] of Object.entries(readRecord(RESEARCH_WINDOW_PANEL_DOCK_STORAGE_KEY))) {
    if (key.startsWith(prefix)) {
      layouts[key.slice(prefix.length)] = layout
    }
  }
  return layouts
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
 * Saves one project's dock over what storage holds now, so a side that saved another project's
 * dock since this window loaded is not wiped; returns the merged docks.
 */
function persistMainLayout(
  known: ResearchPanelDockLayouts,
  projectKey: string,
  layout: ResearchPanelDockLayout
): ResearchPanelDockLayouts {
  const others = readRecord(RESEARCH_PANEL_DOCK_STORAGE_KEY)
  for (const [key, ours] of Object.entries(known)) {
    // Why keep ours when equal: the same object means a mounted dock is not re-applied needlessly.
    if (!(key in others) || savedForm(others[key]) === savedForm(ours)) {
      others[key] = ours
    }
  }
  delete others[projectKey]
  // Why last: the most recently changed project sits last and outlives eviction.
  const merged = evictOldest({ ...others, [projectKey]: layout })
  writeRecord(RESEARCH_PANEL_DOCK_STORAGE_KEY, merged)
  return merged
}

/** Saves one project's dock where this window keeps it; returns this window's docks after. */
export function saveResearchPanelDockLayout(
  known: ResearchPanelDockLayouts,
  projectKey: string,
  layout: ResearchPanelDockLayout
): ResearchPanelDockLayouts {
  const prefix = windowEntryPrefix()
  if (prefix === null) {
    return persistMainLayout(known, projectKey, layout)
  }
  const saved = readRecord(RESEARCH_WINDOW_PANEL_DOCK_STORAGE_KEY)
  delete saved[`${prefix}${projectKey}`]
  writeRecord(
    RESEARCH_WINDOW_PANEL_DOCK_STORAGE_KEY,
    evictOldest({ ...saved, [`${prefix}${projectKey}`]: layout })
  )
  return { ...known, [projectKey]: layout }
}
