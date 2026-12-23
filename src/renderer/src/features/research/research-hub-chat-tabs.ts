import { create } from 'zustand'
import {
  keepUndrawnResearchHubChatTabs,
  moveResearchHubChatTabIn,
  parseResearchHubChatTabs,
  parseResearchHubClosedChatTabs,
  reopenResearchHubChatTabIn,
  withClosedResearchHubChatTab,
  withoutClosedResearchHubChatTab,
  withoutClosedResearchHubChatTabs,
  withRestoredClosedResearchHubChatTabs,
  withResearchHubChatTab,
  type ResearchHubChatTabList,
  type ResearchHubClosedChatTab,
  type ResearchHubClosedChatTabs
} from './research-hub-chat-tabs-model'
import {
  persistSavedRecord,
  readSavedRecord,
  type SavedRecord
} from './research-hub-chat-tabs-storage'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'
import { isResearchWindowSurface } from './research-window-surface'

export const RESEARCH_HUB_CHAT_TABS_STORAGE_KEY = 'aster.research-hub-chat-tabs.v1'
export const RESEARCH_HUB_CLOSED_CHAT_TABS_STORAGE_KEY = 'aster.research-hub-closed-chat-tabs.v1'

type ResearchHubChatTabsState = {
  /** Each project's open chats, keyed like the hub's shown chat (host and workspace). */
  tabs: SavedRecord<ResearchHubChatTabList>
  /** Each project's recently closed tabs, newest last, for ⌘⇧T and Undo. */
  closed: SavedRecord<ResearchHubClosedChatTabs>
}

function sameList(left: ResearchHubChatTabList, right: ResearchHubChatTabList): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index])
}

function sameStack(left: ResearchHubClosedChatTabs, right: ResearchHubClosedChatTabs): boolean {
  return (
    left.length === right.length &&
    left.every(
      (entry, index) =>
        entry.sessionId === right[index].sessionId &&
        entry.index === right[index].index &&
        entry.name === right[index].name &&
        entry.at === right[index].at
    )
  )
}

export function readResearchHubChatTabs(): SavedRecord<ResearchHubChatTabList> {
  return readSavedRecord(RESEARCH_HUB_CHAT_TABS_STORAGE_KEY, parseResearchHubChatTabs)
}

export function readResearchHubClosedChatTabs(): SavedRecord<ResearchHubClosedChatTabs> {
  return readSavedRecord(RESEARCH_HUB_CLOSED_CHAT_TABS_STORAGE_KEY, parseResearchHubClosedChatTabs)
}

export const useResearchHubChatTabs = create<ResearchHubChatTabsState>(() => ({
  tabs: readResearchHubChatTabs(),
  closed: readResearchHubClosedChatTabs()
}))

function update(
  scope: ResearchHubScope,
  change: (list: ResearchHubChatTabList | undefined) => ResearchHubChatTabList | undefined
): void {
  const key = researchHubChatKey(scope)
  const { tabs } = useResearchHubChatTabs.getState()
  // Why storage first: another window may have saved this project's strip a moment ago, before
  // its storage event reached this one; a change applied to the older copy would undo it.
  const current = readResearchHubChatTabs()[key] ?? tabs[key]
  const next = change(current)
  if (next === undefined || (current !== undefined && sameList(current, next))) {
    return
  }
  useResearchHubChatTabs.setState({
    tabs: persistSavedRecord(
      RESEARCH_HUB_CHAT_TABS_STORAGE_KEY,
      parseResearchHubChatTabs,
      sameList,
      tabs,
      key,
      next
    )
  })
}

function updateClosed(
  scope: ResearchHubScope,
  change: (stack: ResearchHubClosedChatTabs) => ResearchHubClosedChatTabs
): void {
  const key = researchHubChatKey(scope)
  const { closed } = useResearchHubChatTabs.getState()
  const current = closed[key] ?? []
  const next = change(current)
  if (next === current || sameStack(current, next)) {
    return
  }
  useResearchHubChatTabs.setState({
    closed: persistSavedRecord(
      RESEARCH_HUB_CLOSED_CHAT_TABS_STORAGE_KEY,
      parseResearchHubClosedChatTabs,
      sameStack,
      closed,
      key,
      next
    )
  })
}

/** The project's open chats in strip order; undefined until it has ever had one open. */
export function researchHubChatTabList(
  scope: ResearchHubScope
): ResearchHubChatTabList | undefined {
  return useResearchHubChatTabs.getState().tabs[researchHubChatKey(scope)]
}

/** The project's recently closed tabs, newest last. */
export function researchHubClosedChatTabs(scope: ResearchHubScope): ResearchHubClosedChatTabs {
  return useResearchHubChatTabs.getState().closed[researchHubChatKey(scope)] ?? []
}

export function useResearchHubChatTabList(
  scope: ResearchHubScope | null
): ResearchHubChatTabList | undefined {
  return useResearchHubChatTabs((state) =>
    scope ? state.tabs[researchHubChatKey(scope)] : undefined
  )
}

/** Opens a chat's tab, or keeps the one it has: every way of showing a chat in the hub ends here. */
export function openResearchHubChatTab(scope: ResearchHubScope, sessionId: string): void {
  update(scope, (list) => withResearchHubChatTab(list ?? [], sessionId))
  updateClosed(scope, (stack) => withoutClosedResearchHubChatTab(stack, sessionId))
}

/**
 * A project the hub showed before tabs existed starts with the chat it showed; one that already
 * has tabs (even none left open) keeps them.
 */
export function seedResearchHubChatTabs(scope: ResearchHubScope, sessionId: string): void {
  update(scope, (list) => (list === undefined ? [sessionId] : undefined))
}

/** What a closed tab remembers beyond its place: the chat's name, agent and when it closed. */
export type ResearchHubClosedChatDetails = Omit<ResearchHubClosedChatTab, 'sessionId' | 'index'>

/**
 * Takes a tab off the strip and remembers where it was. `live` is the strip as drawn (chats that
 * still exist), so tabs of chats deleted elsewhere leave storage too. Closing the chat itself on its
 * host is the caller's (research-hub-chat-close).
 */
export function closeResearchHubChatTab(
  scope: ResearchHubScope,
  sessionId: string,
  live: ResearchHubChatTabList,
  details: ResearchHubClosedChatDetails = {}
): ResearchHubClosedChatTab | null {
  const index = live.indexOf(sessionId)
  update(scope, (list) =>
    // Why only the main window drops tabs whose chats are gone: it owns the tabs. A project window
    // or side draws from a copy that can lag behind, so a chat just opened would read as gone.
    isResearchWindowSurface()
      ? (list ?? live).filter((id) => id !== sessionId)
      : live.filter((id) => id !== sessionId)
  )
  if (index === -1) {
    return null
  }
  const entry = { sessionId, index, ...details }
  updateClosed(scope, (stack) => withClosedResearchHubChatTab(stack, entry))
  return entry
}

/** Remembers a chat as closed without a tab to take off, e.g. one the 1.4.2 upgrade closed. */
export function rememberResearchHubClosedChat(
  scope: ResearchHubScope,
  entry: ResearchHubClosedChatTab
): void {
  updateClosed(scope, (stack) => withClosedResearchHubChatTab(stack, entry))
}

/** Forgets a closed chat: it is open again, its host no longer has it, or it was deleted. */
export function forgetResearchHubClosedChat(scope: ResearchHubScope, sessionId: string): void {
  updateClosed(scope, (stack) => withoutClosedResearchHubChatTab(stack, sessionId))
}

/**
 * Takes chats off Closed without deleting them (they stay on their host); returns Closed as it
 * was, for Undo.
 */
export function removeResearchHubClosedChats(
  scope: ResearchHubScope,
  sessionIds: ReadonlySet<string>
): ResearchHubClosedChatTabs {
  const before = researchHubClosedChatTabs(scope)
  updateClosed(scope, (stack) => withoutClosedResearchHubChatTabs(stack, sessionIds))
  return before
}

/** Undo for removeResearchHubClosedChats: Closed as it was, plus what was closed since. */
export function restoreResearchHubClosedChats(
  scope: ResearchHubScope,
  before: ResearchHubClosedChatTabs
): void {
  updateClosed(scope, (stack) => withRestoredClosedResearchHubChatTabs(stack, before))
}

/** Writes the strip as the hub draws it (see researchHubEffectiveStrip). */
export function saveResearchHubChatTabs(
  scope: ResearchHubScope,
  list: ResearchHubChatTabList
): void {
  update(scope, () => list)
}

/** Puts a closed tab back where it was (⌘⇧T, or Undo on its toast). */
export function reopenResearchHubChatTab(
  scope: ResearchHubScope,
  entry: ResearchHubClosedChatTab,
  live: ResearchHubChatTabList
): void {
  update(scope, (list) => reopenResearchHubChatTabIn(list ?? live, entry))
  updateClosed(scope, (stack) => withoutClosedResearchHubChatTab(stack, entry.sessionId))
}

/** Moves a tab to a slot of the strip as drawn (see moveResearchHubChatTabIn). */
export function moveResearchHubChatTab(
  scope: ResearchHubScope,
  sessionId: string,
  slot: number,
  live: ResearchHubChatTabList
): void {
  update(scope, (list) => {
    const moved = moveResearchHubChatTabIn(live, sessionId, slot)
    // Why: a project window or side may not draw every tab yet (see closeResearchHubChatTab).
    return isResearchWindowSurface() ? keepUndrawnResearchHubChatTabs(list ?? live, moved) : moved
  })
}

/** A deleted chat leaves the strip, and the closed tabs, of the workspace it lived in. */
export function forgetResearchHubChatTab(scope: ResearchHubScope, sessionId: string): void {
  update(scope, (list) =>
    list?.includes(sessionId) ? list.filter((id) => id !== sessionId) : undefined
  )
  updateClosed(scope, (stack) => withoutClosedResearchHubChatTab(stack, sessionId))
}

let followingOtherWindows = false

/** Another window's saved tabs replace this window's copy, so a tab opened there shows here. */
export function followResearchHubChatTabsFromOtherWindows(): void {
  if (followingOtherWindows || typeof window === 'undefined') {
    return
  }
  followingOtherWindows = true
  window.addEventListener('storage', (event) => {
    if (event.key === RESEARCH_HUB_CHAT_TABS_STORAGE_KEY) {
      useResearchHubChatTabs.setState({ tabs: readResearchHubChatTabs() })
    } else if (event.key === RESEARCH_HUB_CLOSED_CHAT_TABS_STORAGE_KEY) {
      useResearchHubChatTabs.setState({ closed: readResearchHubClosedChatTabs() })
    }
  })
}
