import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { researchChatDisplayTitle } from './research-chat-label'
import { researchChatTabName } from './research-chat-person-name'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import {
  closeResearchHubChatTab,
  forgetResearchHubClosedChat,
  rememberResearchHubClosedChat,
  type ResearchHubClosedChatDetails
} from './research-hub-chat-tabs'
import type {
  ResearchHubChatTabList,
  ResearchHubClosedChatTab
} from './research-hub-chat-tabs-model'
import type { ResearchHubScope } from './research-hub-scope'
import { closeResearchChatTab } from './research-window-tab-actions'

// Closing a hub tab closes its chat on its host, as the sidebar's Delete does but keeping the
// conversation and its records, so the strip, the sidebar and the host's own tab list agree.

/** How long a chat counts as closing: its host may list it for a moment after the close. */
const CLOSING_MS = 8000
const closing = new Map<string, number>()

/** Chats being closed or reopened now, which the strip neither adds nor drops on its own. */
export function researchHubClosingChats(now = Date.now()): ReadonlySet<string> {
  for (const [sessionId, until] of closing) {
    if (until <= now) {
      closing.delete(sessionId)
    }
  }
  return new Set(closing.keys())
}

export function markResearchHubChatClosing(sessionId: string, now = Date.now()): void {
  closing.set(sessionId, now + CLOSING_MS)
}

export function clearResearchHubChatClosing(sessionId: string): void {
  closing.delete(sessionId)
}

/** What a closed chat remembers, so Closed can name it and a reopen can give its name back. */
export function researchHubClosedChatDetails(
  tab: ResearchChatSessionTab,
  now = Date.now()
): ResearchHubClosedChatDetails {
  const name = researchChatTabName(tab) ?? researchChatDisplayTitle(tab)
  return {
    name,
    ...(tab.customLabel?.trim() ? { renamed: true as const } : {}),
    agent: tab.agentSessionAgent,
    at: now
  }
}

/** Closes the chat on its host; false when it could not, so its host still lists it. */
export async function closeResearchHubChatOnHost(tab: ResearchChatSessionTab): Promise<boolean> {
  markResearchHubChatClosing(tab.entityId)
  let closed = false
  try {
    closed = await closeResearchChatTab(tab)
  } catch {
    closed = false
  }
  if (!closed) {
    clearResearchHubChatClosing(tab.entityId)
  }
  return closed
}

/**
 * Closes a chat's tab. A chat the sidebar lists closes on its host too (its watches then wait as
 * one card in the project's chat); any other chat (a subtask, a reviewer) only leaves the strip,
 * as it is not listed anywhere else. Returns what was remembered for Undo, or null.
 */
export function closeResearchHubChat(args: {
  scope: ResearchHubScope
  tab: ResearchChatSessionTab
  /** The strip as drawn. */
  strip: ResearchHubChatTabList
  /** The sidebar lists the chat. */
  listed: boolean
}): ResearchHubClosedChatTab | null {
  const { scope, tab, strip, listed } = args
  const details = researchHubClosedChatDetails(tab)
  if (!listed) {
    return closeResearchHubChatTab(scope, tab.entityId, strip, { ...details, hidden: true })
  }
  let entry = closeResearchHubChatTab(scope, tab.entityId, strip, details)
  if (!entry) {
    // Closed from the sidebar while it was not a tab: Closed still lists it.
    entry = { sessionId: tab.entityId, index: strip.length, ...details, untabbed: true }
    rememberResearchHubClosedChat(scope, entry)
  }
  void closeResearchHubChatOnHost(tab).then((closed) => {
    if (closed) {
      return
    }
    forgetResearchHubClosedChat(scope, tab.entityId)
    toast.error(
      translate('research.hub.tabs.closeFailed', 'Could not close “{{title}}”.', {
        title: details.name
      })
    )
  })
  return entry
}
