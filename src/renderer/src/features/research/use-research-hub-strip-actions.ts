import { useEffect } from 'react'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import { researchChatDisplayTitle } from './research-chat-label'
import { closeResearchHubChat, researchHubClosingChats } from './research-hub-chat-close'
import {
  followResearchHubHostReopens,
  RESEARCH_HUB_CLOSE_SETTLE_MS
} from './research-hub-host-reopened'
import { reopenResearchHubClosedChat } from './research-hub-chat-reopen'
import {
  announceClosedResearchHubChat,
  announceClosedResearchHubChats,
  reopenLastClosedResearchHubChatTab
} from './research-hub-chat-tab-undo'
import {
  forgetResearchHubClosedChat,
  researchHubChatTabList,
  researchHubClosedChatTabs
} from './research-hub-chat-tabs'
import {
  closeResearchHubChatTabIn,
  type ResearchHubClosedChatTab
} from './research-hub-chat-tabs-model'
import { researchHubTerminalTabId } from './research-hub-open-chats'
import type { ResearchHubScope } from './research-hub-scope'
import { useResearchHubTerminalAdoptionOnce } from './research-hub-terminal-adoption'
import { closeResearchHubTerminal, showResearchHubTerminal } from './research-hub-terminal-tabs'

export type ResearchHubStripActions = {
  /** Shows a chat or a terminal in the main area. */
  show: (entry: string | null) => void
  /** Closes a tab: a chat on its host, a terminal everywhere (asking first while it runs). */
  close: (entry: string) => void
  /** Closes every other chat; terminals stay. */
  closeOthers: (entry: string) => void
  /** ⌘⇧T: the newest closed chat, back where it was. */
  reopenLast: () => string | null
}

/**
 * What the hub's tabs do. `strip` is the strip as drawn and `shown` the entry on screen; `listed`
 * says which chats the sidebar lists, as only those close on their host.
 */
export function useResearchHubStripActions(args: {
  scope: ResearchHubScope
  strip: readonly string[]
  shown: string | null
  byId: ReadonlyMap<string, ResearchChatSessionTab>
  listed: ReadonlySet<string>
  reconciled: boolean
  /** Shows a chat in the hub (null: none). */
  onShowChat: (sessionId: string | null) => void
}): ResearchHubStripActions {
  const { scope, strip, shown, byId, listed, reconciled, onShowChat } = args

  // Closed lets go of a chat its host opened again (the results card's Reopen, the history list).
  // Why not one the upgrade has yet to settle: it is open only because 1.4.1 hid it.
  useEffect(() => {
    // Why not one still closing: its host may list it for a moment after the close. Why the age
    // too: another window may have closed it, and this one's copy of the tabs lists it a while.
    const closing = researchHubClosingChats()
    const now = Date.now()
    for (const entry of researchHubClosedChatTabs(scope)) {
      const open = strip.includes(entry.sessionId) || (reconciled && byId.has(entry.sessionId))
      const settling = entry.at !== undefined && now - entry.at < RESEARCH_HUB_CLOSE_SETTLE_MS
      if (!entry.hidden && open && !closing.has(entry.sessionId) && !settling) {
        forgetResearchHubClosedChat(scope, entry.sessionId)
      }
    }
  }, [scope, strip, byId, reconciled])

  useResearchHubTerminalAdoptionOnce(scope)

  useEffect(() => followResearchHubHostReopens(), [])

  function show(entry: string | null): void {
    const terminal = entry ? researchHubTerminalTabId(entry) : null
    showResearchHubTerminal(scope, terminal)
    if (!terminal && entry !== shown) {
      onShowChat(entry)
    }
  }

  function showChatAgain(sessionId: string): void {
    showResearchHubTerminal(scope, null)
    onShowChat(sessionId)
  }

  function close(entry: string): void {
    const next = closeResearchHubChatTabIn(strip, entry, shown).shown
    const terminal = researchHubTerminalTabId(entry)
    if (terminal) {
      closeResearchHubTerminal(scope, terminal, () => {
        if (next !== shown) {
          show(next)
        }
      })
      return
    }
    const tab = byId.get(entry)
    if (!tab) {
      return
    }
    const wasShown = entry === shown
    const closed = closeResearchHubChat({ scope, tab, strip, listed: listed.has(entry) })
    if (next !== shown) {
      show(next)
    }
    if (closed) {
      announceClosedResearchHubChat({
        scope,
        sessionId: entry,
        title: researchChatDisplayTitle(tab),
        closedOnHost: !closed.hidden,
        undo: () => void reopenResearchHubClosedChat(scope, closed, wasShown ? showChatAgain : noop)
      })
    }
  }

  function closeOthers(entry: string): void {
    let live = [...strip]
    const closed: ResearchHubClosedChatTab[] = []
    for (const other of strip) {
      const tab = other === entry ? undefined : byId.get(other)
      if (tab) {
        const done = closeResearchHubChat({ scope, tab, strip: live, listed: listed.has(other) })
        live = live.filter((id) => id !== other)
        if (done) {
          closed.push(done)
        }
      }
    }
    if (entry !== shown) {
      show(entry)
    }
    if (closed.length > 0) {
      announceClosedResearchHubChats(closed.length, () => {
        // Why one at a time, leftmost first: each goes back to the place it had.
        void closed
          .toSorted((left, right) => left.index - right.index)
          .reduce<Promise<unknown>>(
            (previous, chat) => previous.then(() => reopenResearchHubClosedChat(scope, chat, noop)),
            Promise.resolve()
          )
      })
    }
  }

  function reopenLast(): string | null {
    const entry = reopenLastClosedResearchHubChatTab(
      scope,
      researchHubChatTabList(scope) ?? strip,
      new Set(byId.keys()),
      showChatAgain
    )
    return entry?.sessionId ?? null
  }

  return { show, close, closeOthers, reopenLast }
}

function noop(): void {}
