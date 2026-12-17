import { researchChatDisplayTitle } from './research-chat-label'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import { bindResearchHubChat, useResearchHubChat } from './research-hub-chat'
import { closeResearchHubChat } from './research-hub-chat-close'
import { reopenResearchHubClosedChat } from './research-hub-chat-reopen'
import { announceClosedResearchHubChat } from './research-hub-chat-tab-undo'
import { researchHubChatTabList } from './research-hub-chat-tabs'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'

/**
 * "Close" on a chat from outside its tab (the sidebar row's menu): what the tab's × does. The chat
 * closes on its host and leaves the strip and the sidebar's open list, waits under Closed, and the
 * toast's Undo brings it back as it was, shown again if it was on screen.
 */
export function closeResearchChatEverywhere(
  scope: ResearchHubScope,
  tab: ResearchChatSessionTab
): void {
  const wasShown =
    useResearchHubChat.getState().sessions[researchHubChatKey(scope)] === tab.entityId
  const strip = researchHubChatTabList(scope) ?? []
  const entry = closeResearchHubChat({ scope, tab, strip, listed: true })
  if (!entry) {
    return
  }
  announceClosedResearchHubChat({
    scope,
    sessionId: tab.entityId,
    title: researchChatDisplayTitle(tab),
    closedOnHost: true,
    undo: () =>
      void reopenResearchHubClosedChat(scope, entry, (sessionId) => {
        if (wasShown) {
          bindResearchHubChat(scope, sessionId)
        }
      })
  })
}
