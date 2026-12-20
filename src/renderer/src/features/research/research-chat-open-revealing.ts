// Opening a chat a branch line names: its parent or one of its branches. Since 1.4.2 a chat has a
// tab here only while it is open (a closed chat, or one a page, worker or agent started, has none),
// so opening one asks its host to publish its tab again first (`agentSession.reveal`), as Undo,
// ⌘⇧T and the Closed list do. A hub chat closed here goes back to the place it had.

import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { revealStructuredSession } from '@/lib/activate-ai-vault-structured-session'
import { useAppStore } from '@/store'
import { refreshLocalStructuredSessionWorktreeTabs } from '@/runtime/local-structured-session-tabs-sync/inventory-refresh'
import { structuredAgentSessionRetirementSettled } from '@/runtime/structured-agent-session-tab-retirement'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import { whenResearchSessionTab } from './research-chat-label'
import {
  reopenResearchHubClosedChat,
  type ResearchHubReopenFailure
} from './research-hub-chat-reopen'
import { forgetResearchHubClosedChat, researchHubClosedChatTabs } from './research-hub-chat-tabs'
import type { ResearchHubScope } from './research-hub-scope'

/** Why the chat did not open, in plain words: the server is away, the chat was deleted, the
 *  server's Aster can't open it, or it did not come back in time. */
export function researchChatOpenFailureText(
  failure: ResearchHubReopenFailure,
  remote: boolean
): string {
  switch (failure) {
    case 'gone':
      return translate('research.chatBranches.openFailed.gone', 'This chat was deleted.')
    case 'host-cannot-open':
      return translate(
        'research.hub.closed.cannotOpen',
        'This chat can’t be opened again until Aster on its host is updated.'
      )
    case 'unreachable':
      if (remote) {
        return translate(
          'research.chatBranches.openFailed.offline',
          "The server isn't connected, so this chat can't open now."
        )
      }
      return translate(
        'research.hub.closed.unavailable',
        'The chat did not open. Try again in a moment.'
      )
    case 'missing':
      return translate(
        'research.hub.closed.unavailable',
        'The chat did not open. Try again in a moment.'
      )
  }
}

function hasChatTab(scope: ResearchHubScope, sessionId: string): boolean {
  return (useAppStore.getState().unifiedTabsByWorktree[scope.workspaceId] ?? []).some(
    (tab) => tab.contentType === 'agent-session' && tab.entityId === sessionId
  )
}

/** The chat's tab, published again by its host when this window has none; why not otherwise. */
async function revealChatTab(
  scope: ResearchHubScope,
  sessionId: string
): Promise<ResearchHubReopenFailure | null> {
  // Why: a close still in flight would take down the tab the reveal publishes.
  await structuredAgentSessionRetirementSettled(sessionId)
  const outcome = await revealStructuredSession({ worktreeId: scope.workspaceId, sessionId })
  if (outcome !== 'revealed') {
    return outcome
  }
  if (scope.hostId === LOCAL_EXECUTION_HOST_ID) {
    await refreshLocalStructuredSessionWorktreeTabs(scope.workspaceId).catch(() => null)
  }
  return (await whenResearchSessionTab(scope.workspaceId, sessionId)) ? null : 'missing'
}

/**
 * Shows a chat with `show` once it has a tab here, publishing it again when it has none. Says why
 * in a toast when it can't (the server is away, the chat was deleted). True once it is shown.
 */
export async function openResearchChatRevealing(
  scope: ResearchHubScope,
  sessionId: string,
  show: (sessionId: string) => unknown
): Promise<boolean> {
  const remote = scope.hostId !== LOCAL_EXECUTION_HOST_ID
  const report = (failure: ResearchHubReopenFailure): void => {
    toast.error(researchChatOpenFailureText(failure, remote))
  }
  if (hasChatTab(scope, sessionId)) {
    show(sessionId)
    return true
  }
  const closed = researchHubClosedChatTabs(scope).find((entry) => entry.sessionId === sessionId)
  if (closed) {
    // Back where it was in the strip, with the name the person gave it.
    return reopenResearchHubClosedChat(scope, closed, show, report)
  }
  const failure = await revealChatTab(scope, sessionId)
  if (failure) {
    if (failure === 'gone') {
      forgetResearchHubClosedChat(scope, sessionId)
    }
    report(failure)
    return false
  }
  show(sessionId)
  return true
}
