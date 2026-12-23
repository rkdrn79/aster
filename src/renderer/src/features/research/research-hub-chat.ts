import { create } from 'zustand'
import type { Tab } from '../../../../shared/tab-types'
import { openResearchHubChatTab } from './research-hub-chat-tabs'
import type { ResearchHubChatTabList } from './research-hub-chat-tabs-model'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'
import { showResearchHubTerminal } from './research-hub-shown-terminal'
import { isResearchPopOutWindow } from './research-window-surface'

export { researchHubChatKey, type ResearchHubScope }

const STORAGE_KEY = 'aster.research-hub-chat.v1'
/** A project window's own picks: a chat shown there leaves the main window's pick alone. */
const WINDOW_STORAGE_KEY = 'aster.research-window-hub-chat.v1'
const MAX_WORKSPACES = 200

function storageKey(): string {
  return isResearchPopOutWindow() ? WINDOW_STORAGE_KEY : STORAGE_KEY
}

/** The picks this window starts with; a project window starts from the main window's. */
function readSaved(): Record<string, string> {
  return isResearchPopOutWindow()
    ? { ...readRecord(STORAGE_KEY), ...readRecord(WINDOW_STORAGE_KEY) }
    : readRecord(STORAGE_KEY)
}

function readRecord(key: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length > 0
      )
    )
  } catch {
    return {}
  }
}

/** Which chat the hub shows in each workspace, remembered on this device. */
export const useResearchHubChat = create<{ sessions: Record<string, string> }>(() => ({
  sessions: readSaved()
}))

/** Called by a project window's entry once it knows its window, before the first render. */
export function hydrateResearchHubChat(): void {
  useResearchHubChat.setState({ sessions: readSaved() })
}

/** Shows a chat in the hub and opens (or keeps) its tab; null shows none. */
export function bindResearchHubChat(scope: ResearchHubScope, sessionId: string | null): void {
  if (sessionId) {
    // Why: a chat asked for (a click in the sidebar, a reopen) replaces a terminal on screen.
    showResearchHubTerminal(scope, null)
  }
  const key = researchHubChatKey(scope)
  const sessions = { ...useResearchHubChat.getState().sessions }
  delete sessions[key]
  if (sessionId) {
    sessions[key] = sessionId
    openResearchHubChatTab(scope, sessionId)
  }
  const keys = Object.keys(sessions)
  for (const stale of keys.slice(0, Math.max(0, keys.length - MAX_WORKSPACES))) {
    delete sessions[stale]
  }
  useResearchHubChat.setState({ sessions })
  try {
    localStorage.setItem(storageKey(), JSON.stringify(sessions))
  } catch {
    // Why: a full storage only means the hub reopens on the most recent chat.
  }
}

type RecencyTab = Pick<Tab, 'entityId' | 'createdAt' | 'lastFocusedAt'>

function latestOf<T extends RecencyTab>(tabs: readonly T[]): T | undefined {
  let latest: T | undefined
  for (const tab of tabs) {
    if (
      !latest ||
      (tab.lastFocusedAt ?? tab.createdAt) > (latest.lastFocusedAt ?? latest.createdAt)
    ) {
      latest = tab
    }
  }
  return latest
}

/**
 * The chat the hub shows. With open tabs: the one the person picked while its tab is open, else
 * the most recently used open tab, else none (every tab closed). Before the project ever had
 * tabs: the picked chat while it exists, else the most recently used hub chat, else none.
 */
export function researchHubSessionId(
  saved: string | undefined,
  chats: readonly RecencyTab[],
  hubChats: readonly RecencyTab[],
  openTabs?: ResearchHubChatTabList
): string | undefined {
  if (openTabs) {
    const open = new Set(openTabs)
    if (saved && open.has(saved) && chats.some((tab) => tab.entityId === saved)) {
      return saved
    }
    return latestOf(chats.filter((tab) => open.has(tab.entityId)))?.entityId
  }
  if (saved && chats.some((tab) => tab.entityId === saved)) {
    return saved
  }
  return latestOf(hubChats)?.entityId
}
