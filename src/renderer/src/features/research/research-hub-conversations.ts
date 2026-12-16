import { useEffect } from 'react'
import type { Tab } from '../../../../shared/tab-types'
import type { ResearchDocument } from '../../../../shared/research/research-records'
import type { ResearchLibraryDocument } from '../../../../shared/research/research-library'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import { researchChatSessionTabs } from './ResearchAgentChatPane'
import {
  researchConversationHome,
  type ResearchConversationHome
} from './research-conversation-home'
import { researchChatIsSubtask } from './research-chat-branches'
import { researchBackgroundTabIsHidden } from './research-background-tab'
import { rebuttalReviewerSessionIds } from './research-rebuttal-reviewer-session'
import { useResearchRecords } from './research-records-store'
import { useResearchLibrary } from './research-library-store'
import { useResearchGraphWorkerSessions } from './research-graph-workers'
import {
  researchHubChatKey,
  researchHubSessionId,
  useResearchHubChat,
  type ResearchHubScope
} from './research-hub-chat'
import { useResearchHubChatTabList } from './research-hub-chat-tabs'

const NO_TABS: readonly Tab[] = []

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
  /** Chats Aster started for research graph nodes: workers, not the person's conversations. */
  graphWorkers: ReadonlySet<string> = new Set()
): ResearchHubConversations {
  const reviewers = new Set(rebuttalReviewerSessionIds(records, scope))
  const hubChats: ResearchHubChat[] = []
  const pageChats: ResearchHubPageChat[] = []
  for (const tab of chats) {
    // Why: subtasks open from the chat they report to; reviewer chats play a simulated reviewer.
    if (
      researchChatIsSubtask(records, scope, tab.entityId) ||
      reviewers.has(tab.entityId) ||
      graphWorkers.has(tab.entityId) ||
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

export function researchHubPageLabel(home: ResearchHubPageChat['home']): string {
  switch (home.kind) {
    case 'writing':
      return translate('research.hub.pageWriting', 'Writing')
    case 'figures':
      return translate('research.hub.pageFigures', 'Figures')
    case 'rebuttal':
      return translate('research.hub.pageRebuttal', 'Rebuttal')
    case 'library':
      return translate('research.hub.pageLibrary', 'Library')
    case 'experiment':
      return translate('research.hub.pageExperiment', 'Experiment')
  }
}

/** The hub's conversations in the open workspace and the one it shows. */
export function useResearchHubConversations(
  scope: ResearchHubScope | null
): ResearchHubConversations & {
  sessionId: string | undefined
} {
  const tabs = useAppStore((state) =>
    scope ? (state.unifiedTabsByWorktree[scope.workspaceId] ?? NO_TABS) : NO_TABS
  )
  const records = useResearchRecords((state) => state.document)
  const library = useResearchLibrary((state) => state.document)
  const saved = useResearchHubChat((state) =>
    scope ? state.sessions[researchHubChatKey(scope)] : undefined
  )
  const openTabs = useResearchHubChatTabList(scope)
  const graphWorkers = useResearchGraphWorkerSessions(scope, tabs.length)
  useEffect(() => {
    void useResearchRecords.getState().load()
    void useResearchLibrary.getState().load()
  }, [])
  if (!scope) {
    return { hubChats: [], pageChats: [], sessionId: undefined }
  }
  const chats = researchChatSessionTabs(useAppStore.getState(), tabs, scope.hostId)
  const conversations = classifyResearchHubConversations(
    chats,
    scope,
    records,
    library,
    graphWorkers
  )
  return {
    ...conversations,
    sessionId: researchHubSessionId(saved, chats, conversations.hubChats, openTabs)
  }
}
