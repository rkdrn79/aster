import type { TerminalTab } from '../../../../shared/terminal-tab-types'
import type { ResearchDocument } from '../../../../shared/research/research-records'
import type { ResearchLibraryDocument } from '../../../../shared/research/research-library'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import { researchHubSessionId } from './research-hub-chat'
import type { SavedRecord } from './research-hub-chat-tabs-storage'
import type {
  ResearchHubChatTabList,
  ResearchHubClosedChatTabs
} from './research-hub-chat-tabs-model'
import { researchHubPageLabel } from './research-hub-conversations'
import { researchHubStripChats, type ResearchHubClosedChat } from './research-hub-open-chats'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'
import { researchHubStripView } from './research-hub-strip-source'
import type { ResearchTreeConversation } from './research-sidebar-tree-types'

/** One project's Chats in the sidebar: the open ones, Closed, and the chat the hub shows. */
export type ResearchSidebarProjectChats = {
  scope: ResearchHubScope
  open: ResearchTreeConversation[]
  closed: ResearchHubClosedChat[]
  hubSessionId: string | undefined
}

/**
 * What the sidebar lists for a project, read the way the hub reads its strip: every chat open on
 * its host (the hub's tabs among them), and Closed. Until a 1.4.1 project is settled, the hub chats
 * its strip had hidden are under Closed, not open.
 */
export function researchSidebarProjectChats(input: {
  scope: ResearchHubScope
  /** The workspace's structured chats this host owns. */
  chats: ResearchChatSessionTab[]
  terminals: readonly TerminalTab[]
  records: ResearchDocument | null
  library: ResearchLibraryDocument | null
  graphWorkers: ReadonlySet<string>
  /** Chats the host started as workers on its own (an art director). */
  hostWorkers?: ReadonlySet<string>
  stored: SavedRecord<ResearchHubChatTabList>
  closed: SavedRecord<ResearchHubClosedChatTabs>
  saved: Readonly<Record<string, string>>
  reconciled: boolean
}): ResearchSidebarProjectChats {
  const key = researchHubChatKey(input.scope)
  const stored = input.stored[key]
  const view = researchHubStripView({
    scope: input.scope,
    chats: input.chats,
    terminals: input.terminals,
    records: input.records,
    library: input.library,
    graphWorkers: input.graphWorkers,
    ...(input.hostWorkers ? { hostWorkers: input.hostWorkers } : {}),
    stored,
    closedStack: input.closed[key] ?? [],
    saved: input.saved[key],
    reconciled: input.reconciled
  })
  const pending = new Set(view.pending)
  const openTabs =
    stored === undefined && !input.reconciled ? undefined : researchHubStripChats(view.strip)
  return {
    scope: input.scope,
    open: [
      ...view.hubChats.filter((tab) => !pending.has(tab.entityId)).map((tab) => ({ tab })),
      ...view.pageChats.map(({ tab, home }) => ({ tab, contextLabel: researchHubPageLabel(home) }))
    ],
    closed: view.closed,
    hubSessionId: researchHubSessionId(input.saved[key], view.chats, view.hubChats, openTabs)
  }
}
