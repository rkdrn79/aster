import type { Tab } from '../../../../shared/tab-types'
import type { ResearchDocument } from '../../../../shared/research/research-records'
import type { ResearchLibraryDocument } from '../../../../shared/research/research-library'
import {
  researchConversationHome,
  type ResearchConversationHome
} from './research-conversation-home'
import { researchChatIsSubtask } from './research-chat-branches'
import { researchBackgroundTabIsHidden } from './research-background-tab'
import { researchChatIsDesktopArtDirector } from './research-worker-chat-names'
import { rebuttalReviewerSessionIds } from './research-rebuttal-reviewer-session'
import type { ResearchHubScope } from './research-hub-scope'

export type ResearchHubChat = Tab & { agentSessionAgent: NonNullable<Tab['agentSessionAgent']> }

export type ResearchHubPageChat = {
  tab: ResearchHubChat
  home: Exclude<ResearchConversationHome, { kind: 'workbench' }>
}

export type ResearchHubConversations = {
  /** Chats that belong to no page: the hub's own. */
  hubChats: ResearchHubChat[]
  /** Chats a page started before the hub, still openable here. */
  pageChats: ResearchHubPageChat[]
}

function byRecency(left: Tab, right: Tab): number {
  return (right.lastFocusedAt ?? right.createdAt) - (left.lastFocusedAt ?? left.createdAt)
}

/** Splits a workspace's structured chats into hub chats and older page-bound chats. */
export function classifyResearchHubConversations(
  chats: readonly ResearchHubChat[],
  scope: ResearchHubScope,
  records: ResearchDocument | null,
  library: ResearchLibraryDocument | null,
  /** Chats Aster started as workers (graph nodes, a host's art director): not the person's. */
  workers: ReadonlySet<string> = new Set()
): ResearchHubConversations {
  const reviewers = new Set(rebuttalReviewerSessionIds(records, scope))
  const hubChats: ResearchHubChat[] = []
  const pageChats: ResearchHubPageChat[] = []
  for (const tab of chats) {
    // Why: subtasks open from the chat they report to; reviewer chats play a simulated reviewer;
    // a worker shows under the chat or figure it works for.
    if (
      researchChatIsSubtask(records, scope, tab.entityId) ||
      reviewers.has(tab.entityId) ||
      workers.has(tab.entityId) ||
      researchChatIsDesktopArtDirector(tab) ||
      researchBackgroundTabIsHidden(records, tab, scope.hostId)
    ) {
      continue
    }
    const home = researchConversationHome(
      records,
      library,
      scope.hostId,
      scope.workspaceId,
      tab.entityId
    )
    if (home.kind === 'workbench') {
      hubChats.push(tab)
    } else {
      pageChats.push({ tab, home })
    }
  }
  hubChats.sort(byRecency)
  pageChats.sort((left, right) => byRecency(left.tab, right.tab))
  return { hubChats, pageChats }
}
