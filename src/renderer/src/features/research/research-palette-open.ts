import { useAppStore } from '@/store'
import { isWebClientLocation } from '@/lib/web-client-location'
import type { ExecutionHostId } from '../../../../shared/execution-host'
import { showResearchTabInHub } from './research-hub-chat-open'
import { enterResearchWorkspace, openResearchView } from './research-navigation'
import { openResearchEditorPanel } from './research-file-open'
import { researchWindowSurfaceTarget } from './research-window-surface'

/** The Research layout owns this window: palette picks open on the hub, not in the Workbench. */
function researchHubOwnsPalette(): boolean {
  return (
    useAppStore.getState().settings?.researchUiEnabled === true &&
    !isWebClientLocation() &&
    researchWindowSurfaceTarget() === null
  )
}

/**
 * A workspace row picked in ⌘K while the Research layout is on: the project opens where the
 * Research layout last left it, as the palette's project rows do. False leaves it to the Code layout.
 */
export function openPaletteWorkspaceInResearch(
  worktreeId: string,
  executionHostId: ExecutionHostId | undefined
): boolean {
  if (!researchHubOwnsPalette()) {
    return false
  }
  enterResearchWorkspace({ id: worktreeId, executionHostId })
  return useAppStore.getState().activeWorktreeId === worktreeId
}

/**
 * A tab row picked in ⌘K while the Research layout is on: a chat becomes the hub's chat, a
 * terminal a Terminal panel, a file or diff an Editor panel, all in that project's hub.
 */
export function openPaletteTabInResearch(target: {
  worktreeId: string
  entityId: string
  contentType: string
  executionHostId?: ExecutionHostId
}): boolean {
  if (!researchHubOwnsPalette()) {
    return false
  }
  if (target.contentType === 'terminal' || target.contentType === 'agent-session') {
    return showResearchTabInHub(target.worktreeId, target.entityId, target.executionHostId)
  }
  if (target.contentType !== 'editor' && target.contentType !== 'diff') {
    return false
  }
  const state = useAppStore.getState()
  if (!state.openFiles.some((file) => file.id === target.entityId)) {
    return false
  }
  if (state.activeWorktreeId !== target.worktreeId) {
    enterResearchWorkspace({ id: target.worktreeId, executionHostId: target.executionHostId })
    if (useAppStore.getState().activeWorktreeId !== target.worktreeId) {
      return false
    }
  }
  openResearchEditorPanel(target.entityId)
  openResearchView('research-hub')
  return true
}
