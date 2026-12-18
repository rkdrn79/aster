import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import {
  removeResearchHubClosedChats,
  researchHubClosedChatTabs,
  restoreResearchHubClosedChats
} from './research-hub-chat-tabs'
import type { ResearchHubClosedChat } from './research-hub-open-chats'
import type { ResearchHubScope } from './research-hub-scope'
import { researchClosedChatName } from './research-sidebar-tree-labels'

// Tidying the sidebar's Closed list. Nothing is deleted: a chat taken off the list stays on its
// host (⌘K and search still find it), and closing it again later lists it again as a new entry.

/** One toast for Closed tidying: a second removal replaces it, so Undo means the latest. */
const TOAST_ID = 'research-closed-chats'
const TOAST_MS = 5000

function offerUndo(message: string, undo: () => void): void {
  toast(message, {
    id: TOAST_ID,
    duration: TOAST_MS,
    action: { label: translate('research.tree.undo', 'Undo'), onClick: undo }
  })
}

/** × or "Remove from list" on a closed chat: it leaves Closed, with Undo. */
export function removeResearchClosedChat(
  scope: ResearchHubScope,
  chat: Pick<ResearchHubClosedChat, 'sessionId' | 'name'>
): void {
  const before = removeResearchHubClosedChats(scope, new Set([chat.sessionId]))
  offerUndo(
    translate('research.tree.closed.removed', 'Removed ‘{{name}}’ from Closed', {
      name: researchClosedChatName(chat.name)
    }),
    () => restoreResearchHubClosedChats(scope, before)
  )
}

/**
 * "Clear list" on the Closed row: every closed chat leaves the list, with Undo; no confirm, as
 * nothing is deleted. A tab that only left the strip (a subtask, kept for ⌘⇧T) is not listed and
 * stays.
 */
export function clearResearchClosedChats(scope: ResearchHubScope): void {
  const listed = researchHubClosedChatTabs(scope).filter((entry) => !entry.hidden)
  if (listed.length === 0) {
    return
  }
  const before = removeResearchHubClosedChats(
    scope,
    new Set(listed.map((entry) => entry.sessionId))
  )
  offerUndo(translate('research.tree.closed.cleared', 'Cleared the Closed list'), () =>
    restoreResearchHubClosedChats(scope, before)
  )
}
