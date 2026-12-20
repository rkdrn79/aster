import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { revealStructuredSession } from '@/lib/activate-ai-vault-structured-session'
import { useAppStore } from '@/store'
import { refreshLocalStructuredSessionWorktreeTabs } from '@/runtime/local-structured-session-tabs-sync/inventory-refresh'
import { structuredAgentSessionRetirementSettled } from '@/runtime/structured-agent-session-tab-retirement'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import { restoreResearchChatName, whenResearchSessionTab } from './research-chat-label'
import { bindResearchHubChat } from './research-hub-chat'
import { clearResearchHubChatClosing, markResearchHubChatClosing } from './research-hub-chat-close'
import {
  forgetResearchHubClosedChat,
  reopenResearchHubChatTab,
  researchHubChatTabList
} from './research-hub-chat-tabs'
import type { ResearchHubClosedChatTab } from './research-hub-chat-tabs-model'
import { researchHostOfflineText } from './research-host-records'
import type { ResearchHubScope } from './research-hub-scope'

// Opening a closed chat again: its host still holds the conversation, so it publishes the chat's
// tab once more (`agentSession.reveal`, as the parked-results card and the history list do), and the
// tab goes back to the place it had in the strip.

function hasChat(scope: ResearchHubScope, sessionId: string): boolean {
  return (useAppStore.getState().unifiedTabsByWorktree[scope.workspaceId] ?? []).some(
    (tab) => tab.contentType === 'agent-session' && tab.entityId === sessionId
  )
}

/** Why a chat did not open again: its host holds no record of it, cannot open it, did not answer,
 *  or published no tab. */
export type ResearchHubReopenFailure = 'gone' | 'host-cannot-open' | 'unreachable' | 'missing'

function cannotOpen(outcome: ResearchHubReopenFailure, remote: boolean): void {
  switch (outcome) {
    case 'gone':
      toast.error(
        translate(
          'research.hub.closed.gone',
          'This chat is no longer on its host, so it can’t be opened again.'
        )
      )
      return
    case 'host-cannot-open':
      toast.error(
        translate(
          'research.hub.closed.cannotOpen',
          'This chat can’t be opened again until Aster on its host is updated.'
        )
      )
      return
    case 'unreachable':
    case 'missing':
      toast.error(
        remote && outcome === 'unreachable'
          ? researchHostOfflineText()
          : translate(
              'research.hub.closed.unavailable',
              'The chat did not open. Try again in a moment.'
            )
      )
  }
}

/** Puts the chat's tab back where it was and shows it, its name as the person left it. */
function settle(
  scope: ResearchHubScope,
  entry: ResearchHubClosedChatTab,
  show: (sessionId: string) => void
): void {
  if (entry.untabbed) {
    forgetResearchHubClosedChat(scope, entry.sessionId)
  } else {
    reopenResearchHubChatTab(scope, entry, researchHubChatTabList(scope) ?? [])
  }
  clearResearchHubChatClosing(entry.sessionId)
  show(entry.sessionId)
  if (entry.renamed && entry.name) {
    void restoreResearchChatName(scope.workspaceId, entry.sessionId, entry.name, { renamed: true })
  }
}

/**
 * Opens a closed chat again (Undo, ⌘⇧T or the sidebar's Closed list) and shows it. A chat its host
 * still lists (one only taken off the strip) comes back at once. True once it is back. `report`
 * says why it did not, as the surface that asked words it (the Closed list's lines by default).
 */
export async function reopenResearchHubClosedChat(
  scope: ResearchHubScope,
  entry: ResearchHubClosedChatTab,
  show: (sessionId: string) => void = (sessionId) => bindResearchHubChat(scope, sessionId),
  report: (failure: ResearchHubReopenFailure, remote: boolean) => void = cannotOpen
): Promise<boolean> {
  const { sessionId } = entry
  if (hasChat(scope, sessionId)) {
    settle(scope, entry, show)
    return true
  }
  // Why: the strip would add the chat at its end the moment its host lists it again.
  markResearchHubChatClosing(sessionId)
  const remote = scope.hostId !== LOCAL_EXECUTION_HOST_ID
  await structuredAgentSessionRetirementSettled(sessionId)
  const outcome = await revealStructuredSession({ worktreeId: scope.workspaceId, sessionId })
  if (outcome !== 'revealed') {
    clearResearchHubChatClosing(sessionId)
    if (outcome === 'gone') {
      forgetResearchHubClosedChat(scope, sessionId)
    }
    report(outcome, remote)
    return false
  }
  if (!remote) {
    await refreshLocalStructuredSessionWorktreeTabs(scope.workspaceId).catch(() => null)
  }
  if (!(await whenResearchSessionTab(scope.workspaceId, sessionId))) {
    clearResearchHubChatClosing(sessionId)
    report('missing', remote)
    return false
  }
  settle(scope, entry, show)
  return true
}
