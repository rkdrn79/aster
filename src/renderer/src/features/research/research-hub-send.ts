import { sendMessageToAgent } from '@/lib/agent-message-send'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { researchChatSessionTabs } from './ResearchAgentChatPane'
import { classifyResearchHubConversations } from './research-hub-conversations'
import {
  researchHubChatKey,
  researchHubSessionId,
  useResearchHubChat,
  type ResearchHubScope
} from './research-hub-chat'
import { researchHubChatTabList } from './research-hub-chat-tabs'
import { useResearchLibrary } from './research-library-store'
import { useResearchRecords } from './research-records-store'
import { withResearchChatSkill } from './research-skill-invocation'
import type { ResearchSkill } from './research-skill-pointers'

/**
 * Sends a request the person made inside a panel (e.g. Explain on a PDF selection) to the hub
 * chat; resolves to an error message, or null once it was delivered.
 */
export async function sendToResearchHubChat(
  scope: ResearchHubScope,
  prompt: string,
  /** The request's job, called at the top of the message (see research-skill-invocation). */
  skill?: ResearchSkill
): Promise<string | null> {
  const state = useAppStore.getState()
  const chats = researchChatSessionTabs(
    state,
    state.unifiedTabsByWorktree[scope.workspaceId] ?? [],
    scope.hostId
  )
  const { hubChats } = classifyResearchHubConversations(
    chats,
    scope,
    useResearchRecords.getState().document,
    useResearchLibrary.getState().document
  )
  const sessionId = researchHubSessionId(
    useResearchHubChat.getState().sessions[researchHubChatKey(scope)],
    chats,
    hubChats,
    researchHubChatTabList(scope)
  )
  if (!sessionId) {
    return translate('research.hub.sendNoChat', 'Start a chat beside the panels first.')
  }
  const result = await sendMessageToAgent({
    worktreeId: scope.workspaceId,
    target: { kind: 'structured-session', sessionId },
    prompt: withResearchChatSkill(prompt, { workspaceId: scope.workspaceId, sessionId, skill })
  })
  if (result.status === 'sent') {
    return null
  }
  if (result.status === 'not-ready') {
    return translate('research.hub.sendNotReady', 'The chat is still starting. Try again shortly.')
  }
  if (result.status === 'unconfirmed') {
    return translate(
      'research.hub.sendUnconfirmed',
      'Delivery could not be confirmed. Check the chat first.'
    )
  }
  return translate('research.hub.sendRefused', 'The chat did not accept the request.')
}
