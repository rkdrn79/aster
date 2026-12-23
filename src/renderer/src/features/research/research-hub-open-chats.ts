import type {
  ResearchHubChatTabList,
  ResearchHubClosedChatTabs
} from './research-hub-chat-tabs-model'

// One set of open things: the hub's tabs and the sidebar's Chats list show the same chats. A chat's
// host says whether it is open; the strip only keeps the order. Pure, so the strip and the sidebar
// derive the same answer from the same inputs.

const TERMINAL_PREFIX = 'terminal:'

/** A terminal's entry in the strip; chats are their plain session id. */
export function researchHubTerminalEntry(terminalTabId: string): string {
  return `${TERMINAL_PREFIX}${terminalTabId}`
}

/** The terminal tab an entry names, or null for a chat. */
export function researchHubTerminalTabId(entry: string): string | null {
  return entry.startsWith(TERMINAL_PREFIX) ? entry.slice(TERMINAL_PREFIX.length) || null : null
}

/** A chat as the strip weighs it: newer chats join the end. */
export type ResearchHubOpenChat = { entityId: string; createdAt: number }

export type ResearchHubStripInput = {
  /** The saved strip, or undefined while the project never had one. */
  stored: ResearchHubChatTabList | undefined
  /** The chat the hub showed before tabs, which starts a project that never had a strip. */
  seed: string | undefined
  /** The person's own hub chats open on their host (no page, worker or agent chats). */
  hubChats: readonly ResearchHubOpenChat[]
  /** Every chat of the workspace that is open on its host, listed or not (a subtask, say). */
  existing: ReadonlySet<string>
  /** Terminal tabs that are still there. */
  terminals: ReadonlySet<string>
  /** The project is past the 1.4.1 upgrade, which every project now is (research-hub-chat-reconciled). */
  reconciled: boolean
  /** Chats being closed now, which their host may list for a moment longer. */
  closing: ReadonlySet<string>
}

export type ResearchHubStrip = {
  /** The tabs, left to right. */
  strip: string[]
  /**
   * Hub chats that 1.4.1 kept out of the strip. Until the project is settled they count as closed:
   * they show under Closed, not as open, and the upgrade closes them on their host.
   */
  pending: string[]
}

/**
 * The strip as drawn: its own entries in their order while their chat or terminal is there. A
 * terminal that is gone (closed elsewhere, or not restored after a restart) drops out quietly.
 */
export function researchHubEffectiveStrip(input: ResearchHubStripInput): ResearchHubStrip {
  const base = input.stored ?? (input.seed ? [input.seed] : [])
  const strip: string[] = []
  for (const entry of base) {
    const terminal = researchHubTerminalTabId(entry)
    const there = terminal ? input.terminals.has(terminal) : input.existing.has(entry)
    if (there && !strip.includes(entry)) {
      strip.push(entry)
    }
  }
  if (input.reconciled) {
    return { strip, pending: [] }
  }
  const pending = input.hubChats
    .filter((chat) => !strip.includes(chat.entityId) && !input.closing.has(chat.entityId))
    .toSorted((left, right) => right.createdAt - left.createdAt)
    .map((chat) => chat.entityId)
  return { strip, pending }
}

/** The chats among the strip's entries. */
export function researchHubStripChats(strip: readonly string[]): string[] {
  return strip.filter((entry) => researchHubTerminalTabId(entry) === null)
}

/** The terminals among the strip's entries, as their terminal tab ids. */
export function researchHubStripTerminals(strip: readonly string[]): string[] {
  return strip.flatMap((entry) => researchHubTerminalTabId(entry) ?? [])
}

/** A closed chat the sidebar lists under Closed. */
export type ResearchHubClosedChat = { sessionId: string; name: string | null; agent: string | null }

/** What a chat that is still open on its host is called, for a Closed row. */
export type ResearchHubChatDescriber = (
  sessionId: string
) => { name: string | null; agent: string | null } | null

/**
 * What Closed lists, newest first: the chats closed here that their host has not opened again,
 * then the ones the upgrade has yet to close. A tab that only left the strip (a subtask) is not a
 * closed chat, nor is a worker Aster started. A chat its host still has is named as its tab names
 * it now.
 */
export function researchHubClosedChats(
  stack: ResearchHubClosedChatTabs,
  existing: ReadonlySet<string>,
  pending: readonly string[],
  describe: ResearchHubChatDescriber,
  /** A worker Aster started (an art director), which is never one of the person's chats. */
  isWorker: (sessionId: string, name: string | null) => boolean = () => false
): ResearchHubClosedChat[] {
  const open = new Set([...existing].filter((id) => !pending.includes(id)))
  const closed: ResearchHubClosedChat[] = []
  const add = (sessionId: string, name?: string, agent?: string): void => {
    if (open.has(sessionId) || closed.some((entry) => entry.sessionId === sessionId)) {
      return
    }
    const live = describe(sessionId)
    const shown = live?.name ?? name ?? null
    if (isWorker(sessionId, shown)) {
      return
    }
    closed.push({ sessionId, name: shown, agent: live?.agent ?? agent ?? null })
  }
  for (const entry of stack.toReversed()) {
    if (!entry.hidden) {
      add(entry.sessionId, entry.name, entry.agent)
    }
  }
  for (const sessionId of pending) {
    add(sessionId)
  }
  return closed
}
