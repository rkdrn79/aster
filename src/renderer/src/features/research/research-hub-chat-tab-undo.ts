import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import {
  reopenResearchHubChatTab,
  researchHubChatTabList,
  researchHubClosedChatTabs
} from './research-hub-chat-tabs'
import {
  lastClosedResearchHubChatTab,
  type ResearchHubChatTabList,
  type ResearchHubClosedChatTab
} from './research-hub-chat-tabs-model'
import type { ResearchHubScope } from './research-hub-scope'
import {
  RESEARCH_WATCH_HEADS_UP_MS,
  RESEARCH_WATCH_HEADS_UP_WAIT_MS,
  researchChatWaitingHiddenText,
  researchChatWaitingWhat
} from './research-watch-close-notice'

/** One toast for closed tabs: a second close replaces it, so Undo always means the latest. */
export const RESEARCH_HUB_TAB_CLOSED_TOAST_ID = 'research-hub-chat-tab-closed'
const TOAST_MS = 5000
/** Bumped by every close and every reopen, so a late heads-up never revives an old toast. */
let closeToastGeneration = 0

/**
 * "Closed “title” · Undo" after a tab closes. Undo puts the tab back where it was and shows the
 * chat again when it was the one on screen. The hub lifts toasts above its composer.
 *
 * A chat that waits on jobs says so in the same toast. The host is asked first, for a moment, so
 * the toast usually appears once, already saying it; only a slow host shows the plain line first,
 * and the longer line then replaces it in place, in the same voice.
 */
export function announceClosedResearchHubChatTab(
  scope: ResearchHubScope,
  entry: ResearchHubClosedChatTab,
  title: string,
  wasShown: boolean,
  show: (sessionId: string) => void
): void {
  const generation = ++closeToastGeneration
  const current = (): boolean => generation === closeToastGeneration
  const action = {
    label: translate('research.tree.undo', 'Undo'),
    onClick: () => {
      closeToastGeneration += 1
      // Why read the strip now: tabs may have opened or moved since the close.
      reopenResearchHubChatTab(scope, entry, researchHubChatTabList(scope) ?? [])
      if (wasShown) {
        show(entry.sessionId)
      }
    }
  }
  const plain = (): void => {
    toast(translate('research.hub.tabs.closed', 'Closed “{{title}}”', { title }), {
      id: RESEARCH_HUB_TAB_CLOSED_TOAST_ID,
      duration: TOAST_MS,
      action
    })
  }
  const waiting = (what: string): void => {
    toast(researchChatWaitingHiddenText(title, what), {
      id: RESEARCH_HUB_TAB_CLOSED_TOAST_ID,
      duration: RESEARCH_WATCH_HEADS_UP_MS,
      action
    })
  }
  const asked = researchChatWaitingWhat(scope, entry.sessionId)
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

/**
 * ⌘⇧T: reopens the newest closed tab whose chat still exists and shows it; returns its session,
 * or null when there is nothing to reopen.
 */
export function reopenLastClosedResearchHubChatTab(
  scope: ResearchHubScope,
  list: ResearchHubChatTabList,
  live: ReadonlySet<string>
): string | null {
  const entry = lastClosedResearchHubChatTab(researchHubClosedChatTabs(scope), live, new Set(list))
  if (!entry) {
    return null
  }
  reopenResearchHubChatTab(scope, entry, list)
  closeToastGeneration += 1
  toast.dismiss(RESEARCH_HUB_TAB_CLOSED_TOAST_ID)
  return entry.sessionId
}
