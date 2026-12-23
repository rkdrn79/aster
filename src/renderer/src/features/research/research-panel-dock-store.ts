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
  setResearchPanelDockCollapsedInLayout,
  setResearchPanelDockWidthInLayout,
  type ResearchPanel,
  type ResearchPanelDockLayout,
  type ResearchPanelOpenResult,
  type ResearchPanelRequest
} from './research-panel-dock-layout'
import {
  evenResearchPanelColumnsInLayout,
  moveResearchPanelBesideColumnInLayout,
  moveResearchPanelInLayout,
  reopenResearchPanelInLayout
} from './research-panel-dock-layout-edit'
import {
  readResearchPanelDockLayouts,
  researchPanelDockIsWindowOwn,
  RESEARCH_PANEL_DOCK_STORAGE_KEY,
  saveResearchPanelDockLayout
} from './research-panel-dock-storage'
import {
  askBeforeClosingResearchEditorPanel,
  releaseResearchEditorFilesOfClosedPanels,
  researchEditorPanelHoldsUnsavedFile
} from './research-editor-panel-close'
import {
  closedResearchPanels,
  closedResearchPanelsBetween,
  forgetClosedResearchPanels,
  rememberClosedResearchPanels,
  type ClosedResearchPanel
} from './research-panel-closed-stack'
import {
  closedResearchPanelIsOpen,
  closingResearchEditorFile,
  holdResearchEditorFileWhileAsking
} from './research-panel-dock-editor-files'
import { askToMakeRoomInResearchDock } from './research-panel-dock-full'

export { readResearchPanelDockLayouts, RESEARCH_PANEL_DOCK_STORAGE_KEY }

type ResearchPanelDockState = {
  /** Each project's dock, keyed like the sidebar's per-project state. */
  layouts: Record<string, ResearchPanelDockLayout>
}

export const useResearchPanelDock = create<ResearchPanelDockState>(() => ({
  layouts: readResearchPanelDockLayouts()
}))

/** Called by a project window's entry once it knows its window, before the first render. */
export function hydrateResearchPanelDock(): void {
  useResearchPanelDock.setState({ layouts: readResearchPanelDockLayouts() })
}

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

/** Applies a change to a project's dock, saves it and remembers the panels it closed. */
export function updateResearchPanelDock(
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
  // Why before the files are released: an Editor panel comes back by reopening its file.
  const closed = closedResearchPanelsBetween(current, next, closingResearchEditorFile)
  const saved = saveResearchPanelDockLayout(layouts, projectKey, next)
  useResearchPanelDock.setState({ layouts: saved })
  rememberClosedResearchPanels(projectKey, closed)
  // Why: an Editor panel is a view of an open file; once no panel shows it, the file closes too
  // instead of lingering as a tab of the hidden Code layout.
  releaseResearchEditorFilesOfClosedPanels(current, next, saved)
}

/** A full dock lets a hidden tab go only when that does not close a file with unsaved edits. */
function canEvict(panel: ResearchPanel): boolean {
  return !researchEditorPanelHoldsUnsavedFile(panel, useResearchPanelDock.getState().layouts)
}

/**
 * Applies an open (new or reopened) to the dock. When the dock is full of unsaved files it opens
 * nothing and asks the person to close the oldest one; `retry` runs once that file has closed.
 */
function openInDock(
  projectKey: string | null,
  kind: ResearchPanelRequest['kind'],
  open: (layout: ResearchPanelDockLayout) => ResearchPanelOpenResult,
  retry: () => void
): string | null {
  let opened: string | null = null
  let blockedBy: string | null = null
  updateResearchPanelDock(projectKey, (layout) => {
    const result = open(layout)
    if (result.id === null) {
      blockedBy = result.blockedBy
      return layout
    }
    opened = result.id
    return result.layout
  })
  const blocked = blockedBy ? researchPanelDockLayout(projectKey).panels[blockedBy] : undefined
  if (blocked) {
    askToMakeRoomInResearchDock(blocked, kind, () =>
      closeResearchPanel(blocked.id, { projectKey }, retry)
    )
  }
  return opened
}

let followingOtherWindows = false

/**
 * Another window's saved dock replaces this window's copy, so panels opened there show here. A
 * project window keeps its own docks and follows none.
 */
export function followResearchPanelDockFromOtherWindows(): void {
  if (followingOtherWindows || typeof window === 'undefined' || researchPanelDockIsWindowOwn()) {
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

export type ResearchPanelDockOptions = { projectKey?: string | null }
type DockOptions = ResearchPanelDockOptions

/** The project a dock change is for: the one asked for, else the open one. */
export function researchPanelDockProjectKey(options: DockOptions | undefined): string | null {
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
  const projectKey = researchPanelDockProjectKey(options)
  return openInDock(
    projectKey,
    request.kind,
    (layout) =>
      openResearchPanelInLayout(layout, request, createPanelId, options?.placement, canEvict),
    () => openResearchPanel(request, { ...options, projectKey })
  )
}

/** What ⌘⇧T in the dock would bring back: the newest closed panel that is not open again. */
export function nextClosedResearchPanel(
  projectKey: string | null
): { index: number; entry: ClosedResearchPanel } | null {
  const layout = researchPanelDockLayout(projectKey)
  const stack = closedResearchPanels(projectKey)
  const index = stack.findIndex((entry) => !closedResearchPanelIsOpen(layout, entry))
  return index === -1 ? null : { index, entry: stack[index] }
}

/**
 * Opens the project's last closed panel again where it sat (⌘⇧T in the dock, or `+ Panel`). One
 * that is open again already is skipped, so the key always brings back something.
 */
export function reopenClosedResearchPanel(options?: DockOptions): string | null {
  const projectKey = researchPanelDockProjectKey(options)
  if (!projectKey) {
    return null
  }
  const next = nextClosedResearchPanel(projectKey)
  if (!next) {
    forgetClosedResearchPanels(projectKey, closedResearchPanels(projectKey).length)
    return null
  }
  forgetClosedResearchPanels(projectKey, next.index + 1)
  const { entry } = next
  const target =
    entry.kind === 'editor' && entry.file
      ? // Why reopen the file: an Editor panel's file closed with it and comes back under a new id.
        useAppStore
          .getState()
          .openFile(entry.file, { preview: false, focusEditor: false, selection: 'none' })
      : entry.target
  const closed = { ...entry, target }
  return openInDock(
    projectKey,
    entry.kind,
    (layout) => reopenResearchPanelInLayout(layout, closed, createPanelId, canEvict),
    () => openResearchPanel({ kind: closed.kind, target }, { projectKey })
  )
}

/** Points an open panel at another object (a terminal picked from its list), in place. */
export function retargetResearchPanel(
  id: string,
  target: string | null,
  options?: DockOptions
): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), (layout) => {
    const panel = layout.panels[id]
    if (!panel || panel.target === target) {
      return layout
    }
    return {
      ...layout,
      panels: { ...layout.panels, [id]: { ...panel, target, revision: panel.revision + 1 } }
    }
  })
}

/** Closes a panel; `onClosed` runs once it has (after an unsaved file's save prompt, if any). */
export function closeResearchPanel(id: string, options?: DockOptions, onClosed?: () => void): void {
  const projectKey = researchPanelDockProjectKey(options)
  const close = (): void => {
    updateResearchPanelDock(projectKey, (layout) => closeResearchPanelInLayout(layout, id))
    onClosed?.()
  }
  const { layouts } = useResearchPanelDock.getState()
  const panel = projectKey ? layouts[projectKey]?.panels[id] : undefined
  if (panel && askBeforeClosingResearchEditorPanel(panel, layouts, close)) {
    holdResearchEditorFileWhileAsking(panel)
    return
  }
  close()
}

export function activateResearchPanel(id: string, options?: DockOptions): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), (layout) =>
    activateResearchPanelInLayout(layout, id)
  )
}

export function moveResearchPanelToNewColumn(id: string, options?: DockOptions): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), (layout) =>
    moveResearchPanelToNewColumnInLayout(layout, id, createPanelId)
  )
}

export function moveResearchPanelToNeighbour(
  id: string,
  direction: -1 | 1,
  options?: DockOptions
): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), (layout) =>
    moveResearchPanelToNeighbourInLayout(layout, id, direction)
  )
}

/** Drops a tab among the tabs of a column (its own, to reorder, or another, to move it there). */
export function moveResearchPanel(
  id: string,
  columnId: string,
  index: number,
  options?: DockOptions
): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), (layout) =>
    moveResearchPanelInLayout(layout, id, columnId, index)
  )
}

/** Drops a tab on a column's edge: it becomes a column of its own on that side. */
export function moveResearchPanelBesideColumn(
  id: string,
  beside: string,
  side: 'before' | 'after',
  options?: DockOptions
): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), (layout) =>
    moveResearchPanelBesideColumnInLayout(layout, id, beside, side, createPanelId)
  )
}

/** Puts the columns back to an even share of the dock (a double click on their gap). */
export function evenResearchPanelColumns(options?: DockOptions): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), evenResearchPanelColumnsInLayout)
}

export function resizeResearchPanelColumns(
  weights: readonly number[],
  options?: DockOptions
): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), (layout) =>
    resizeResearchPanelColumnsInLayout(layout, weights)
  )
}

export function setResearchPanelDockWidth(width: number | null, options?: DockOptions): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), (layout) =>
    setResearchPanelDockWidthInLayout(layout, width)
  )
}

/** Folds the project's dock away (the chat takes the width) or back; kept across restarts. */
export function setResearchPanelDockCollapsed(collapsed: boolean, options?: DockOptions): void {
  updateResearchPanelDock(researchPanelDockProjectKey(options), (layout) =>
    setResearchPanelDockCollapsedInLayout(layout, collapsed)
  )
}
