import { useEffect } from 'react'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { openLinkedFileInEditor } from '@/lib/editor-file-link-open'
import { isWebClientLocation } from '@/lib/web-client-location'
import {
  setWorkspaceFileOpenRouter,
  type WorkspaceFileOpenRequest,
  type WorkspaceFileOpenResult
} from '@/lib/workspace-file-open'
import { detectLanguage } from '@/lib/language-detect'
import { toWorktreeRelativePath } from '@/lib/terminal-links'
import type { GitStatusEntry } from '../../../../shared/git-status-types'
import { isResearchPage, openResearchView } from './research-navigation'
import {
  activateResearchPanel,
  currentResearchPanelProjectKey,
  openResearchPanel,
  researchPanelDockLayout
} from './research-panel-dock-store'
import { MAX_RESEARCH_PANEL_COLUMNS } from './research-panel-dock-layout'
import { isResearchPopOutWindow, researchWindowSurfaceTarget } from './research-window-surface'

/**
 * Whether this window opens files in its own hub: the main window, and a project window, which has
 * its own editor and dock. A side still opens them in the main window's editor.
 */
function researchWindowOpensFilesHere(): boolean {
  return researchWindowSurfaceTarget() === null || isResearchPopOutWindow()
}

/**
 * Shows an open file (or diff) as an editor panel in the project's hub. It joins the column that
 * already holds an editor; opened from Files or Changes it takes a column of its own beside them,
 * so the list stays in view.
 */
export function openResearchEditorPanel(fileId: string): void {
  const projectKey = currentResearchPanelProjectKey()
  const layout = researchPanelDockLayout(projectKey)
  const editorColumn = layout.columns.find((column) =>
    column.panelIds.some((id) => layout.panels[id]?.kind === 'editor')
  )
  if (editorColumn) {
    activateResearchPanel(editorColumn.activeId, { projectKey })
    openResearchPanel({ kind: 'editor', target: fileId }, { projectKey })
    return
  }
  const focused = layout.columns.find((column) => column.id === layout.focusedColumnId)
  const fromList = focused ? layout.panels[focused.activeId]?.kind : undefined
  const beside =
    (fromList === 'files' || fromList === 'changes') &&
    layout.columns.length < MAX_RESEARCH_PANEL_COLUMNS
  openResearchPanel(
    { kind: 'editor', target: fileId },
    { projectKey, placement: beside ? 'side' : 'tab' }
  )
}

/** The hub is on screen here, so files open beside its chat instead of in tabs. */
function researchHubShowsFiles(state: AppState): boolean {
  return (
    state.settings?.researchUiEnabled === true &&
    isResearchPage(state.activeView) &&
    state.activeWorktreeId !== null &&
    !isWebClientLocation() &&
    researchWindowOpensFilesHere()
  )
}

/** Whether the hub on screen is this workspace's, so its changed files open as the hub's panels. */
export function researchHubShowsWorkspace(
  workspaceId: string,
  state: AppState = useAppStore.getState()
): boolean {
  return researchHubShowsFiles(state) && state.activeWorktreeId === workspaceId
}

function requestWorkspaceId(request: WorkspaceFileOpenRequest): string | null {
  switch (request.kind) {
    case 'file':
    case 'link':
      return request.file.worktreeId
    case 'preview':
      return null
    case 'uncommitted':
    case 'branch':
      return request.worktreeId
  }
}

/**
 * The uncommitted change git status last listed for a file the agent edited: the working-tree side
 * first, then an untracked file, then the staged side. Null when the file has no such change (it
 * is committed already, outside the workspace, or has no diff to show).
 */
function changedEntryOf(
  state: AppState,
  workspaceId: string,
  workspacePath: string,
  filePath: string
): GitStatusEntry | null {
  const relativePath = toWorktreeRelativePath(filePath, workspacePath)
  if (!relativePath) {
    return null
  }
  const entries = (state.gitStatusByWorktree[workspaceId] ?? []).filter(
    (entry) =>
      entry.path === relativePath &&
      entry.status !== 'deleted' &&
      !entry.submodule &&
      entry.conflictStatus !== 'unresolved'
  )
  return (
    entries.find((entry) => entry.area === 'unstaged') ??
    entries.find((entry) => entry.area === 'untracked') ??
    entries[0] ??
    null
  )
}

/**
 * Whether a changed file's link opens as its diff here: the hub shows this workspace and git still
 * lists a change for the file. The popover then names its row "Open diff", not "Open file".
 */
export function researchHubOpensFileAsDiff(workspaceId: string, filePath: string): boolean {
  const state = useAppStore.getState()
  if (!researchHubShowsFiles(state) || state.activeWorktreeId !== workspaceId) {
    return false
  }
  const workspacePath = state.getKnownWorktreeById(workspaceId)?.path
  return Boolean(workspacePath && changedEntryOf(state, workspaceId, workspacePath, filePath))
}

function routeToHub(
  request: WorkspaceFileOpenRequest,
  openInTabs: (request: WorkspaceFileOpenRequest) => WorkspaceFileOpenResult
): WorkspaceFileOpenResult | null {
  const state = useAppStore.getState()
  // Why the same workspace only: a file of another workspace belongs to that workspace's hub.
  if (!researchHubShowsFiles(state) || requestWorkspaceId(request) !== state.activeWorktreeId) {
    return null
  }
  if (request.kind === 'file') {
    // Why not a preview: the next open would replace it and empty the panel showing it.
    const fileId = state.openFile(request.file, {
      ...request.options,
      preview: false,
      focusEditor: false,
      selection: 'none'
    })
    openResearchEditorPanel(fileId)
    return { surface: 'editor', fileId }
  }
  if (request.kind === 'link') {
    if (request.intent === 'diff' && !request.clientLocal && request.isCurrentRequest()) {
      // Why: a chat's changed-file chip is about what changed, so it shows the diff when git
      // still lists one; a file with no change left opens as the file.
      const workspacePath = state.getKnownWorktreeById(request.file.worktreeId)?.path
      const entry = workspacePath
        ? changedEntryOf(state, request.file.worktreeId, workspacePath, request.file.filePath)
        : null
      if (workspacePath && entry) {
        return routeToHub(
          {
            kind: 'uncommitted',
            worktreeId: request.file.worktreeId,
            worktreePath: workspacePath,
            entry
          },
          openInTabs
        )
      }
    }
    const opened = openLinkedFileInEditor(
      request.file,
      null,
      request.position,
      request.isCurrentRequest
    )
    if (!opened) {
      return { surface: 'refused' }
    }
    openResearchEditorPanel(opened.fileId)
    return { surface: 'editor', fileId: opened.fileId }
  }
  if (request.kind === 'uncommitted' || request.kind === 'branch') {
    const result = openInTabs({
      ...request,
      intent: 'diff',
      options: { ...request.options, preview: false }
    })
    const fileId = useAppStore.getState().activeFileId
    if (fileId) {
      openResearchEditorPanel(fileId)
    }
    return result
  }
  return null
}

/**
 * Opens a project file as an editor panel in the hub of the workspace that is open now, for a
 * research page's "Open in editor". False when the hub cannot show it (Research layout off, a
 * side, a phone, another workspace); the caller then opens it its own way.
 */
export function openFileInResearchHub(
  workspaceId: string,
  files: readonly { absolutePath: string; relativePath: string }[]
): boolean {
  const state = useAppStore.getState()
  if (
    state.settings?.researchUiEnabled !== true ||
    state.activeWorktreeId !== workspaceId ||
    isWebClientLocation() ||
    !researchWindowOpensFilesHere()
  ) {
    return false
  }
  // Why the last one last: it is the file the person asked for, so its panel is the shown tab.
  for (const file of files) {
    const fileId = state.openFile(
      {
        filePath: file.absolutePath,
        relativePath: file.relativePath,
        worktreeId: workspaceId,
        language: detectLanguage(file.absolutePath),
        mode: 'edit'
      },
      { preview: false, focusEditor: false, selection: 'none' }
    )
    openResearchEditorPanel(fileId)
  }
  openResearchView('research-hub')
  return true
}

/**
 * The right sidebar's Files and Source Control shortcuts on a research page: those lists are the
 * hub's Files and Changes panels there. False when no project is open in the Research layout.
 */
export function openResearchSidebarPanel(kind: 'files' | 'changes'): boolean {
  if (!researchHubShowsFiles(useAppStore.getState())) {
    return false
  }
  openResearchPanel({ kind })
  openResearchView('research-hub')
  return true
}

/** While the Research layout is on, files and diffs opened from the hub open as its panels. */
export function useResearchFileOpenRouting(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      return
    }
    setWorkspaceFileOpenRouter(routeToHub)
    return () => setWorkspaceFileOpenRouter(null)
  }, [enabled])
}
