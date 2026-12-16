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
  researchPanelIsOpenInLayout,
  resizeResearchPanelColumnsInLayout,
  setResearchPanelDockCollapsedInLayout,
  setResearchPanelDockWidthInLayout,
  type ResearchPanel,
  type ResearchPanelDockLayout,
  type ResearchPanelOpenResult,
  type ResearchPanelRequest
} from './research-panel-dock-layout'
import {
  closeOtherResearchPanelsInLayout,
  closeResearchPanelsInLayout,
  closeResearchPanelsToTheRightInLayout,
  evenResearchPanelColumnsInLayout,
  moveResearchPanelBesideColumnInLayout,
  moveResearchPanelInLayout,
  reopenResearchPanelInLayout
} from './research-panel-dock-layout-edit'
import { parseResearchPanelDockLayout } from './research-panel-dock-layout-parse'
import {
  askBeforeClosingResearchEditorPanel,
  releaseResearchEditorFilesOfClosedPanels,
  researchEditorPanelHoldsUnsavedFile
} from './research-editor-panel-close'
import {
  closedResearchPanels,
  closedResearchPanelsBetween,
  editorFileSnapshot,
  forgetClosedResearchPanels,
  rememberClosedResearchPanels,
  type ClosedResearchEditorFile,
  type ClosedResearchPanel
} from './research-panel-closed-stack'
import { askToMakeRoomInResearchDock } from './research-panel-dock-full'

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

/** Editor panels waiting on their file's save prompt: the file is gone by the time they close. */
const filesAwaitingClose = new Map<string, ClosedResearchEditorFile>()

function closingEditorFile(panel: ResearchPanel): ClosedResearchEditorFile | undefined {
  const waiting = filesAwaitingClose.get(panel.id)
  if (waiting) {
    filesAwaitingClose.delete(panel.id)
    return waiting
  }
  const file = useAppStore.getState().openFiles.find((entry) => entry.id === panel.target)
  return file ? editorFileSnapshot(file) : undefined
}

function holdFileWhileAsking(panel: ResearchPanel): void {
  const file = useAppStore.getState().openFiles.find((entry) => entry.id === panel.target)
  if (file) {
    filesAwaitingClose.set(panel.id, editorFileSnapshot(file))
  }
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
  // Why before the files are released: an Editor panel comes back by reopening its file.
  const closed = closedResearchPanelsBetween(current, next, closingEditorFile)
  const saved = persistLayout(layouts, projectKey, next)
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
  update(projectKey, (layout) => {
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
  return openInDock(
    projectKey,
    request.kind,
    (layout) =>
      openResearchPanelInLayout(layout, request, createPanelId, options?.placement, canEvict),
    () => openResearchPanel(request, { ...options, projectKey })
  )
}

/** True when a closed panel is open again already (for a file: a panel shows that file). */
function closedPanelIsOpen(layout: ResearchPanelDockLayout, entry: ClosedResearchPanel): boolean {
  if (entry.kind !== 'editor') {
    return researchPanelIsOpenInLayout(layout, entry)
  }
  const file = entry.file
  const open = file
    ? useAppStore
        .getState()
        .openFiles.find(
          (candidate) =>
            candidate.filePath === file.filePath &&
            candidate.worktreeId === file.worktreeId &&
            candidate.mode === file.mode
        )
    : undefined
  return (
    open !== undefined && researchPanelIsOpenInLayout(layout, { kind: 'editor', target: open.id })
  )
}

/** What ⌘⇧T in the dock would bring back: the newest closed panel that is not open again. */
export function nextClosedResearchPanel(
  projectKey: string | null
): { index: number; entry: ClosedResearchPanel } | null {
  const layout = researchPanelDockLayout(projectKey)
  const stack = closedResearchPanels(projectKey)
  const index = stack.findIndex((entry) => !closedPanelIsOpen(layout, entry))
  return index === -1 ? null : { index, entry: stack[index] }
}

/**
 * Opens the project's last closed panel again where it sat (⌘⇧T in the dock, or `+ Panel`). One
 * that is open again already is skipped, so the key always brings back something.
 */
export function reopenClosedResearchPanel(options?: DockOptions): string | null {
  const projectKey = projectKeyFor(options)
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
  update(projectKeyFor(options), (layout) => {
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
  const projectKey = projectKeyFor(options)
  const close = (): void => {
    update(projectKey, (layout) => closeResearchPanelInLayout(layout, id))
    onClosed?.()
  }
  const { layouts } = useResearchPanelDock.getState()
  const panel = projectKey ? layouts[projectKey]?.panels[id] : undefined
  if (panel && askBeforeClosingResearchEditorPanel(panel, layouts, close)) {
    holdFileWhileAsking(panel)
    return
  }
  close()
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

/**
 * Closes several tabs in one change. An Editor panel whose file has unsaved edits stays and asks
 * first, as closing it alone does, and closes once the file is saved or discarded.
 */
function closeResearchPanelsAskingFirst(
  projectKey: string | null,
  change: (layout: ResearchPanelDockLayout, keep: ReadonlySet<string>) => ResearchPanelDockLayout
): void {
  const { layouts } = useResearchPanelDock.getState()
  const current = projectKey ? layouts[projectKey] : undefined
  if (!projectKey || !current) {
    return
  }
  const projected = change(current, new Set())
  const after = { ...layouts, [projectKey]: projected }
  const byFile = new Map<string, string[]>()
  for (const panel of Object.values(current.panels)) {
    if (!(panel.id in projected.panels) && panel.kind === 'editor' && panel.target) {
      byFile.set(panel.target, [...(byFile.get(panel.target) ?? []), panel.id])
    }
  }
  const keep = new Set<string>()
  for (const ids of byFile.values()) {
    // Why one ask per file: the save prompt answers for the file, so every panel on it waits.
    const close = (): void =>
      update(projectKey, (layout) => closeResearchPanelsInLayout(layout, ids))
    if (askBeforeClosingResearchEditorPanel(current.panels[ids[0]], after, close)) {
      ids.forEach((id) => {
        keep.add(id)
        holdFileWhileAsking(current.panels[id])
      })
    }
  }
  update(projectKey, (layout) => change(layout, keep))
}

export function closeOtherResearchPanels(id: string, options?: DockOptions): void {
  closeResearchPanelsAskingFirst(projectKeyFor(options), (layout, keep) =>
    closeOtherResearchPanelsInLayout(layout, id, keep)
  )
}

export function closeResearchPanelsToTheRight(id: string, options?: DockOptions): void {
  closeResearchPanelsAskingFirst(projectKeyFor(options), (layout, keep) =>
    closeResearchPanelsToTheRightInLayout(layout, id, keep)
  )
}

/** Drops a tab among the tabs of a column (its own, to reorder, or another, to move it there). */
export function moveResearchPanel(
  id: string,
  columnId: string,
  index: number,
  options?: DockOptions
): void {
  update(projectKeyFor(options), (layout) => moveResearchPanelInLayout(layout, id, columnId, index))
}

/** Drops a tab on a column's edge: it becomes a column of its own on that side. */
export function moveResearchPanelBesideColumn(
  id: string,
  beside: string,
  side: 'before' | 'after',
  options?: DockOptions
): void {
  update(projectKeyFor(options), (layout) =>
    moveResearchPanelBesideColumnInLayout(layout, id, beside, side, createPanelId)
  )
}

/** Puts the columns back to an even share of the dock (a double click on their gap). */
export function evenResearchPanelColumns(options?: DockOptions): void {
  update(projectKeyFor(options), evenResearchPanelColumnsInLayout)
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

/** Folds the project's dock away (the chat takes the width) or back; kept across restarts. */
export function setResearchPanelDockCollapsed(collapsed: boolean, options?: DockOptions): void {
  update(projectKeyFor(options), (layout) =>
    setResearchPanelDockCollapsedInLayout(layout, collapsed)
  )
}
