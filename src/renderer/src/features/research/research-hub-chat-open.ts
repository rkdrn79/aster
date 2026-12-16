import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../shared/constants'
import { normalizeExecutionHostId } from '../../../../shared/execution-host'
import { useAppStore } from '@/store'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { isWebClientLocation } from '@/lib/web-client-location'
import { bindResearchHubChat } from './research-hub-chat'
import { enterResearchWorkspace, openResearchView } from './research-navigation'
import { openResearchPanel } from './research-panel-dock-store'
import { researchWindowSurfaceTarget } from './research-window-surface'

/**
 * Shows a chat or terminal agent of a workspace in that project's hub: a chat becomes the hub's
 * chat, a terminal opens as a Terminal panel. False when the Research layout is off, this is a
 * project window or a phone, or the tab is not here (yet); the caller then opens it its own way.
 */
export function showResearchTabInHub(
  workspaceId: string,
  entityId: string,
  hostId?: string | null
): boolean {
  const state = useAppStore.getState()
  if (
    state.settings?.researchUiEnabled !== true ||
    // Why: the floating terminal has its own panel over every view.
    workspaceId === FLOATING_TERMINAL_WORKTREE_ID ||
    researchWindowSurfaceTarget() !== null ||
    isWebClientLocation()
  ) {
    return false
  }
  const tab = (state.unifiedTabsByWorktree[workspaceId] ?? []).find(
    (candidate) => candidate.entityId === entityId || candidate.id === entityId
  )
  if (!tab) {
    return false
  }
  const host =
    tab.executionHostId ??
    normalizeExecutionHostId(hostId) ??
    getResolvedExecutionHostIdForWorktree(state, workspaceId)
  if (!host) {
    return false
  }
  if (state.activeWorktreeId !== workspaceId) {
    enterResearchWorkspace({ id: workspaceId, executionHostId: host })
  }
  if (tab.contentType === 'terminal') {
    openResearchPanel({ kind: 'terminal', target: tab.entityId })
  } else {
    bindResearchHubChat({ hostId: host, workspaceId }, tab.entityId)
  }
  openResearchView('research-hub')
  return true
}
