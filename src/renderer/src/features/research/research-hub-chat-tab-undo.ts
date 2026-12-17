import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { researchHubClosedChatTabs } from './research-hub-chat-tabs'
import {
  lastClosedResearchHubChatTab,
  type ResearchHubChatTabList,
  type ResearchHubClosedChatTab
} from './research-hub-chat-tabs-model'
import { reopenResearchHubClosedChat } from './research-hub-chat-reopen'
import type { ResearchHubScope } from './research-hub-scope'
import {
  RESEARCH_WATCH_HEADS_UP_MS,
  RESEARCH_WATCH_HEADS_UP_WAIT_MS,
  researchChatWaitingClosedText,
  researchChatWaitingWhat
} from './research-watch-close-notice'

/** One toast for closed tabs: a second close replaces it, so Undo always means the latest. */
export const RESEARCH_HUB_TAB_CLOSED_TOAST_ID = 'research-hub-chat-tab-closed'
const TOAST_MS = 5000
/** Bumped by every close and every reopen, so a late heads-up never revives an old toast. */
let closeToastGeneration = 0

/**
 * "Closed “title” · Undo" after a chat closes. Undo opens it again where it was. The hub lifts
 * toasts above its composer.
 *
 * A closed chat that waits on jobs says so in the same toast: their results will wait as one card
 * in the project's chat. The host is asked first, for a moment, so the toast usually appears once,
 * already saying it; only a slow host shows the plain line first, and the longer one then replaces
 * it in place. A tab that only left the strip (its chat goes on) is never waiting on anyone here.
 */
export function announceClosedResearchHubChat(args: {
  scope: ResearchHubScope
  sessionId: string
  title: string
  /** The chat closed on its host, not only its tab. */
  closedOnHost: boolean
  undo: () => void
}): void {
  const generation = ++closeToastGeneration
  const current = (): boolean => generation === closeToastGeneration
  const message = translate('research.hub.tabs.closed', 'Closed “{{title}}”', {
    title: args.title
  })
  const action = {
    label: translate('research.tree.undo', 'Undo'),
    onClick: () => {
      closeToastGeneration += 1
      args.undo()
    }
  }
  const plain = (): void => {
    toast(message, { id: RESEARCH_HUB_TAB_CLOSED_TOAST_ID, duration: TOAST_MS, action })
  }
  if (!args.closedOnHost) {
    plain()
    return
  }
  const waiting = (what: string): void => {
    toast(message, {
      id: RESEARCH_HUB_TAB_CLOSED_TOAST_ID,
      description: researchChatWaitingClosedText(what),
      duration: RESEARCH_WATCH_HEADS_UP_MS,
      action
    })
  }
  const asked = researchChatWaitingWhat(args.scope, args.sessionId)
  let timer: ReturnType<typeof setTimeout> | undefined
  const slow = new Promise<'slow'>((resolve) => {
    timer = setTimeout(() => resolve('slow'), RESEARCH_WATCH_HEADS_UP_WAIT_MS)
  })
  void Promise.race([asked, slow]).then(async (first) => {
    clearTimeout(timer)
    if (!current()) {
      return
    }
    if (first !== 'slow') {
      return first === null ? plain() : waiting(first)
    }
    plain()
    const what = await asked
    if (what !== null && current()) {
      waiting(what)
    }
  })
}

/** "Closed 3 chats · Undo" after Close other tabs. */
export function announceClosedResearchHubChats(count: number, undo: () => void): void {
  closeToastGeneration += 1
  const message = translate('research.hub.tabs.closedMany', 'Closed {{count}} chats', {
    count,
    defaultValue_one: 'Closed {{count}} chat'
  })
  toast(message, {
    id: RESEARCH_HUB_TAB_CLOSED_TOAST_ID,
    duration: TOAST_MS,
    action: {
      label: translate('research.tree.undo', 'Undo'),
      onClick: () => {
        closeToastGeneration += 1
        undo()
      }
    }
  })
}

/**
 * ⌘⇧T: opens the newest closed chat again and shows it; returns it, or null when there is nothing
 * to reopen. A chat closed on its host comes back once its host has published it again.
 */
export function reopenLastClosedResearchHubChatTab(
  scope: ResearchHubScope,
  list: ResearchHubChatTabList,
  live: ReadonlySet<string>,
  show: (sessionId: string) => void
): ResearchHubClosedChatTab | null {
  const entry = lastClosedResearchHubChatTab(researchHubClosedChatTabs(scope), live, new Set(list))
  if (!entry) {
    return null
  }
  closeToastGeneration += 1
  toast.dismiss(RESEARCH_HUB_TAB_CLOSED_TOAST_ID)
  void reopenResearchHubClosedChat(scope, entry, show)
  return entry
}
