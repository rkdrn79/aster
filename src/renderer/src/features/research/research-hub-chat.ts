import { create } from 'zustand'
import type { Tab } from '../../../../shared/tab-types'

const STORAGE_KEY = 'aster.research-hub-chat.v1'
const MAX_WORKSPACES = 200

export type ResearchHubScope = { hostId: string; workspaceId: string }

/** Session IDs are only unique within the workspace and execution host that own them. */
export function researchHubChatKey(scope: ResearchHubScope): string {
  return JSON.stringify([scope.hostId, scope.workspaceId])
}

function readSaved(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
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

export function bindResearchHubChat(scope: ResearchHubScope, sessionId: string | null): void {
  const key = researchHubChatKey(scope)
  const sessions = { ...useResearchHubChat.getState().sessions }
  delete sessions[key]
  if (sessionId) {
    sessions[key] = sessionId
  }
  const keys = Object.keys(sessions)
  for (const stale of keys.slice(0, Math.max(0, keys.length - MAX_WORKSPACES))) {
    delete sessions[stale]
  }
  useResearchHubChat.setState({ sessions })
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
  } catch {
    // Why: a full storage only means the hub reopens on the most recent chat.
  }
}

/**
 * The chat the hub shows: the one the person picked while it still exists, else their most
 * recently used hub chat, else none.
 */
export function researchHubSessionId(
  saved: string | undefined,
  chats: readonly Pick<Tab, 'entityId' | 'createdAt' | 'lastFocusedAt'>[],
  hubChats: readonly Pick<Tab, 'entityId' | 'createdAt' | 'lastFocusedAt'>[]
): string | undefined {
  if (saved && chats.some((tab) => tab.entityId === saved)) {
    return saved
  }
  let latest: (typeof hubChats)[number] | undefined
  for (const tab of hubChats) {
    if (
      !latest ||
      (tab.lastFocusedAt ?? tab.createdAt) > (latest.lastFocusedAt ?? latest.createdAt)
    ) {
      latest = tab
    }
  }
  return latest?.entityId
}
