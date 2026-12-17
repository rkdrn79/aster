import type { Tab } from '../../../../shared/tab-types'
import { isStructuredTab } from '../../../../shared/structured-agent-session-tab'
import type { AppState } from '@/store/types'
import { structuredAgentSessionOwnerForTab } from '@/runtime/structured-agent-session-owner'

export type ResearchChatSessionTab = Tab & {
  contentType: 'agent-session'
  agentSessionAgent: NonNullable<Tab['agentSessionAgent']>
}

/** Structured chats in a workspace that the given host owns. */
export function researchChatSessionTabs(
  state: AppState,
  tabs: readonly Tab[],
  hostId: string
): ResearchChatSessionTab[] {
  return tabs.filter((tab): tab is ResearchChatSessionTab => {
    if (!isStructuredTab(tab) || !tab.agentSessionAgent) {
      return false
    }
    return structuredAgentSessionOwnerForTab(state, tab) === hostId
  })
}

/** The tab as a structured chat, or null for anything else (a terminal agent, say). */
export function asResearchChatSessionTab(tab: Tab): ResearchChatSessionTab | null {
  return tab.contentType === 'agent-session' && tab.agentSessionAgent
    ? { ...tab, contentType: 'agent-session', agentSessionAgent: tab.agentSessionAgent }
    : null
}
