import { useMemo } from 'react'
import type { Tab } from '../../../../shared/tab-types'
import type { ResearchDocument } from '../../../../shared/research/research-records'
import type { ResearchLibraryDocument } from '../../../../shared/research/research-library'
import type { TerminalTab } from '../../../../shared/terminal-tab-types'
import { useAppStore } from '@/store'
import { researchChatSessionTabs, type ResearchChatSessionTab } from './research-chat-session-tabs'
import { researchChatAgent } from './research-chat-agent'
import { researchChatDisplayTitle } from './research-chat-label'
import { researchGraphWorkerSet, useResearchGraphWorkerSet } from './research-graph-workers'
import { researchHubSessionId, useResearchHubChat } from './research-hub-chat'
import { researchHubClosingChats } from './research-hub-chat-close'
import { researchHubReconciled, useResearchHubReconciled } from './research-hub-chat-reconciled'
import { researchHostWorkerSet, useResearchHostWorkerSet } from './research-host-workers'
import { researchChatNameIsDesktopArtDirector } from './research-worker-chat-names'
import { useResearchHubChatTabs } from './research-hub-chat-tabs'
import type {
  ResearchHubChatTabList,
  ResearchHubClosedChatTabs
} from './research-hub-chat-tabs-model'
import {
  classifyResearchHubConversations,
  type ResearchHubConversations
} from './research-hub-conversations-classify'
import {
  researchHubClosedChats,
  researchHubEffectiveStrip,
  type ResearchHubClosedChat,
  type ResearchHubStrip
} from './research-hub-open-chats'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'
import { useResearchLibrary } from './research-library-store'
import { useResearchRecords } from './research-records-store'

const NO_TABS: readonly Tab[] = []
const NO_TERMINALS: readonly TerminalTab[] = []

export type ResearchHubStripSource = {
  scope: ResearchHubScope
  /** The workspace's structured chats this host owns (researchChatSessionTabs). */
  chats: ResearchChatSessionTab[]
  /** The workspace's terminals, as the store holds them. */
  terminals: readonly TerminalTab[]
  records: ResearchDocument | null
  library: ResearchLibraryDocument | null
  graphWorkers: ReadonlySet<string>
  /** Chats the host started as workers on its own (research-host-workers.ts). */
  hostWorkers?: ReadonlySet<string>
  stored: ResearchHubChatTabList | undefined
  closedStack: ResearchHubClosedChatTabs
  /** The chat the person last picked here. */
  saved: string | undefined
  reconciled: boolean
}

export type ResearchHubStripView = ResearchHubStrip &
  ResearchHubConversations & {
    /** Every structured chat of the workspace this host owns, listed or not. */
    chats: ResearchChatSessionTab[]
    /** The sidebar's Closed list, newest first. */
    closed: ResearchHubClosedChat[]
  }

/** The strip, the listed chats and Closed for one project, from what the app holds now. */
export function researchHubStripView(source: ResearchHubStripSource): ResearchHubStripView {
  const { chats } = source
  const workers = source.hostWorkers?.size
    ? new Set([...source.graphWorkers, ...source.hostWorkers])
    : source.graphWorkers
  const conversations = classifyResearchHubConversations(
    chats,
    source.scope,
    source.records,
    source.library,
    workers
  )
  const existing = new Set(chats.map((tab) => tab.entityId))
  const strip = researchHubEffectiveStrip({
    stored: source.stored,
    seed:
      source.stored === undefined
        ? researchHubSessionId(source.saved, chats, conversations.hubChats)
        : undefined,
    hubChats: conversations.hubChats,
    existing,
    terminals: new Set(source.terminals.map((tab) => tab.id)),
    reconciled: source.reconciled,
    closing: researchHubClosingChats()
  })
  const byId = new Map(chats.map((tab) => [tab.entityId, tab]))
  const closed = researchHubClosedChats(
    source.closedStack,
    existing,
    strip.pending,
    (id) => {
      const tab = byId.get(id)
      return tab ? { name: researchChatDisplayTitle(tab), agent: researchChatAgent(tab) } : null
    },
    (id, name) => workers.has(id) || (name !== null && researchChatNameIsDesktopArtDirector(name))
  )
  return { ...strip, ...conversations, chats, closed }
}

/** The hub's strip for a project, kept live; null without a project. */
export function useResearchHubStripView(
  scope: ResearchHubScope | null
): ResearchHubStripView | null {
  const key = scope ? researchHubChatKey(scope) : null
  const tabs = useAppStore((state) =>
    scope ? (state.unifiedTabsByWorktree[scope.workspaceId] ?? NO_TABS) : NO_TABS
  )
  const terminals = useAppStore((state) =>
    scope ? (state.tabsByWorktree[scope.workspaceId] ?? NO_TERMINALS) : NO_TERMINALS
  )
  const records = useResearchRecords((state) => state.document)
  const library = useResearchLibrary((state) => state.document)
  const graphWorkers = useResearchGraphWorkerSet(scope)
  const hostWorkers = useResearchHostWorkerSet(scope)
  const stored = useResearchHubChatTabs((state) => (key ? state.tabs[key] : undefined))
  const closedStack = useResearchHubChatTabs((state) => (key ? state.closed[key] : undefined))
  const saved = useResearchHubChat((state) => (key ? state.sessions[key] : undefined))
  const reconciled = useResearchHubReconciled(scope)
  return useMemo(
    () =>
      scope
        ? researchHubStripView({
            scope,
            chats: researchChatSessionTabs(useAppStore.getState(), tabs, scope.hostId),
            terminals,
            records,
            library,
            graphWorkers,
            hostWorkers,
            stored,
            closedStack: closedStack ?? [],
            saved,
            reconciled
          })
        : null,
    [
      scope,
      tabs,
      terminals,
      records,
      library,
      graphWorkers,
      hostWorkers,
      stored,
      closedStack,
      saved,
      reconciled
    ]
  )
}

/** The same, read from the stores outside React (the 1.4.2 upgrade). */
export function researchHubStripViewNow(
  scope: ResearchHubScope,
  options: { reconciled?: boolean } = {}
): ResearchHubStripView {
  const state = useAppStore.getState()
  const key = researchHubChatKey(scope)
  const { tabs, closed } = useResearchHubChatTabs.getState()
  return researchHubStripView({
    scope,
    chats: researchChatSessionTabs(
      state,
      state.unifiedTabsByWorktree[scope.workspaceId] ?? NO_TABS,
      scope.hostId
    ),
    terminals: state.tabsByWorktree[scope.workspaceId] ?? NO_TERMINALS,
    records: useResearchRecords.getState().document,
    library: useResearchLibrary.getState().document,
    graphWorkers: researchGraphWorkerSet(scope),
    hostWorkers: researchHostWorkerSet(scope),
    stored: tabs[key],
    closedStack: closed[key] ?? [],
    saved: useResearchHubChat.getState().sessions[key],
    reconciled: options.reconciled ?? researchHubReconciled(scope)
  })
}
