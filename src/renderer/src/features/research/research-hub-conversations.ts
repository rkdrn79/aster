import { useEffect } from 'react'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import type {
  ResearchHubConversations,
  ResearchHubPageChat
} from './research-hub-conversations-classify'
import { useResearchRecords } from './research-records-store'
import { useResearchLibrary } from './research-library-store'
import { useResearchGraphWorkerSessions } from './research-graph-workers'
import { useResearchHostWorkerReads } from './research-host-workers'
import {
  researchHubChatKey,
  researchHubSessionId,
  useResearchHubChat,
  type ResearchHubScope
} from './research-hub-chat'
import { useResearchHubReconciled } from './research-hub-chat-reconciled'
import { useResearchHubChatTabList } from './research-hub-chat-tabs'
import { researchHubStripChats } from './research-hub-open-chats'
import { useResearchHubStripView, type ResearchHubStripView } from './research-hub-strip-source'

export {
  classifyResearchHubConversations,
  type ResearchHubChat,
  type ResearchHubConversations,
  type ResearchHubPageChat
} from './research-hub-conversations-classify'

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

/**
 * The hub's conversations in the open workspace, its strip and Closed list, and the chat it shows:
 * the one picked while its tab is open, else the most recently used open one.
 */
export function useResearchHubConversations(
  scope: ResearchHubScope | null
): ResearchHubConversations & {
  sessionId: string | undefined
  view: ResearchHubStripView | null
} {
  const tabCount = useAppStore((state) =>
    scope ? (state.unifiedTabsByWorktree[scope.workspaceId]?.length ?? 0) : 0
  )
  const saved = useResearchHubChat((state) =>
    scope ? state.sessions[researchHubChatKey(scope)] : undefined
  )
  const stored = useResearchHubChatTabList(scope)
  const reconciled = useResearchHubReconciled(scope)
  // Why here: the hub reads the graphs and its host's worker ledger again while it is open, so a
  // worker's new tab stays hidden.
  useResearchGraphWorkerSessions(scope, tabCount)
  useResearchHostWorkerReads(scope ? [scope] : [], tabCount)
  useEffect(() => {
    void useResearchRecords.getState().load()
    void useResearchLibrary.getState().load()
  }, [])
  const view = useResearchHubStripView(scope)
  if (!scope || !view) {
    return { hubChats: [], pageChats: [], sessionId: undefined, view: null }
  }
  const openTabs =
    stored === undefined && !reconciled ? undefined : researchHubStripChats(view.strip)
  return {
    hubChats: view.hubChats,
    pageChats: view.pageChats,
    sessionId: researchHubSessionId(saved, view.chats, view.hubChats, openTabs),
    view
  }
}
