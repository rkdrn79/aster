import { useAppStore } from '@/store'
import { activateAndRevealWorkspace } from '@/lib/worktree-activation'
import { showResearchTabInHub } from '@/features/research/research-hub-chat-open'
import type { Tab } from '../../../../shared/tab-types'

/** Opens a subagent as its group's active tab; the strip drops it again once another tab is chosen.
 *  In the Research layout it opens as the hub's chat instead. */
export function openSubagentTab(tab: Tab): boolean {
  if (showResearchTabInHub(tab.worktreeId, tab.entityId, tab.executionHostId)) {
    return true
  }
  const revealed = activateAndRevealWorkspace(
    tab.worktreeId,
    tab.executionHostId ? { executionHostId: tab.executionHostId } : undefined
  )
  if (revealed === false) {
    return false
  }
  useAppStore.getState().activateTab(tab.id, { worktreeId: tab.worktreeId })
  return true
}
