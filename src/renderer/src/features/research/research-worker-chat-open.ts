import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { revealStructuredSession } from '@/lib/activate-ai-vault-structured-session'
import { refreshLocalStructuredSessionWorktreeTabs } from '@/runtime/local-structured-session-tabs-sync/inventory-refresh'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import { whenResearchSessionTab } from './research-chat-label'
import { showResearchTabInHub } from './research-hub-chat-open'
import type { ResearchHubScope } from './research-hub-scope'

// A worker's chat (an art director) stays out of the person's chats; opening it from what shows it
// (the Figures panel's art director, its chip under the chat that asked) is the person's own open,
// so it becomes a hub tab as any chat they open does. A chat its host no longer shows is published
// again first, as a reopen does.

export async function openResearchWorkerChat(
  scope: ResearchHubScope,
  sessionId: string
): Promise<boolean> {
  if (showResearchTabInHub(scope.workspaceId, sessionId, scope.hostId)) {
    return true
  }
  const outcome = await revealStructuredSession({ worktreeId: scope.workspaceId, sessionId })
  if (outcome === 'revealed') {
    if (scope.hostId === LOCAL_EXECUTION_HOST_ID) {
      await refreshLocalStructuredSessionWorktreeTabs(scope.workspaceId).catch(() => null)
    }
    if (
      (await whenResearchSessionTab(scope.workspaceId, sessionId)) &&
      showResearchTabInHub(scope.workspaceId, sessionId, scope.hostId)
    ) {
      return true
    }
  }
  toast.error(
    outcome === 'gone'
      ? translate(
          'research.hub.closed.gone',
          'This chat is no longer on its host, so it can’t be opened again.'
        )
      : translate(
          'research.hub.closed.unavailable',
          'The chat did not open. Try again in a moment.'
        )
  )
  return false
}
