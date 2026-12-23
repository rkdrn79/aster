/**
 * The hub's open tabs in strip order: a chat's session id, or a terminal as `terminal:<tab id>`
 * (see research-hub-open-chats). Closing a chat's tab closes the chat on its host, as the sidebar
 * does; it never deletes it, and it can be opened again.
 */
export type ResearchHubChatTabList = readonly string[]

/** The most tabs one project keeps; past it the leftmost tab gives way to the new one. */
export const MAX_RESEARCH_HUB_CHAT_TABS = 64

/** Opens a chat's tab at the end of the strip; a chat that already has one keeps its place. */
export function withResearchHubChatTab(
  list: ResearchHubChatTabList,
  sessionId: string
): ResearchHubChatTabList {
  if (list.includes(sessionId)) {
    return list
  }
  const next = [...list, sessionId]
  return next.length > MAX_RESEARCH_HUB_CHAT_TABS
    ? next.slice(next.length - MAX_RESEARCH_HUB_CHAT_TABS)
    : next
}

/** The tabs whose chats still exist; a deleted chat's tab drops out. */
export function liveResearchHubChatTabs(
  list: ResearchHubChatTabList,
  live: ReadonlySet<string>
): ResearchHubChatTabList {
  const kept = list.filter((sessionId) => live.has(sessionId))
  return kept.length === list.length ? list : kept
}

/**
 * Closes a tab. When it was the shown chat, the tab to its right is shown next, else the one to
 * its left, else none.
 */
export function closeResearchHubChatTabIn(
  list: ResearchHubChatTabList,
  sessionId: string,
  shownId: string | null
): { list: ResearchHubChatTabList; shown: string | null } {
  const index = list.indexOf(sessionId)
  if (index === -1) {
    return { list, shown: shownId }
  }
  const next = list.filter((id) => id !== sessionId)
  if (shownId !== sessionId) {
    return { list: next, shown: shownId }
  }
  return { list: next, shown: next[index] ?? next[index - 1] ?? null }
}

/**
 * Moves a tab to a slot between tabs: slot 0 is before the first tab and `list.length` after the
 * last, counted before the tab leaves its place (what a drop indicator points at).
 */
export function moveResearchHubChatTabIn(
  list: ResearchHubChatTabList,
  sessionId: string,
  slot: number
): ResearchHubChatTabList {
  const from = list.indexOf(sessionId)
  if (from === -1) {
    return list
  }
  const bounded = Math.max(0, Math.min(list.length, Math.round(slot)))
  const to = bounded > from ? bounded - 1 : bounded
  if (to === from) {
    return list
  }
  const next = list.filter((id) => id !== sessionId)
  next.splice(to, 0, sessionId)
  return next
}

/**
 * `drawn` (a strip as one window draws it, perhaps reordered) with the entries of `stored` it did
 * not draw put back in their slots, so a window that draws fewer tabs than another (a project
 * window drawing from a copy of the tabs) never drops the other's.
 */
export function keepUndrawnResearchHubChatTabs(
  stored: ResearchHubChatTabList,
  drawn: ResearchHubChatTabList
): ResearchHubChatTabList {
  const next = [...drawn]
  stored.forEach((entry, slot) => {
    if (!next.includes(entry)) {
      next.splice(Math.min(slot, next.length), 0, entry)
    }
  })
  return next.length === drawn.length ? drawn : next
}

/** The next or previous tab from the shown one, wrapping around; null with no tabs. */
export function cycleResearchHubChatTab(
  list: ResearchHubChatTabList,
  shownId: string | null | undefined,
  direction: 1 | -1
): string | null {
  if (list.length === 0) {
    return null
  }
  const index = shownId ? list.indexOf(shownId) : -1
  if (index === -1) {
    return (direction === 1 ? list[0] : list.at(-1)) ?? null
  }
  return list[(index + direction + list.length) % list.length]
}

/** Saved strips; anything malformed is dropped, so a bad entry only costs that project its tabs. */
export function parseResearchHubChatTabs(value: unknown): Record<string, ResearchHubChatTabList> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  const saved: Record<string, ResearchHubChatTabList> = {}
  for (const [key, list] of Object.entries(value)) {
    if (!Array.isArray(list)) {
      continue
    }
    const ids = list.filter((id): id is string => typeof id === 'string' && id.length > 0)
    saved[key] = [...new Set(ids)].slice(-MAX_RESEARCH_HUB_CHAT_TABS)
  }
  return saved
}

/**
 * A closed tab, remembered so ⌘⇧T, the toast's Undo or the sidebar's Closed list puts it back where
 * it was. The name and agent are what the chat was called when it closed: a closed chat has no tab
 * left to read them from. `hidden` marks a chat that only left the strip (a subtask, say), which
 * stays open on its host and is not listed under Closed.
 */
export type ResearchHubClosedChatTab = {
  sessionId: string
  index: number
  name?: string
  /** The name was the person's own rename, so a reopen gives it back. */
  renamed?: true
  agent?: string
  /** When it closed, in ms. */
  at?: number
  hidden?: true
  /** It was not a tab when it closed (closed from the sidebar), so Undo does not make it one. */
  untabbed?: true
}
export type ResearchHubClosedChatTabs = readonly ResearchHubClosedChatTab[]

/** How many closed tabs a project remembers; older ones are forgotten. */
export const MAX_RESEARCH_HUB_CLOSED_CHAT_TABS = 50

/** Remembers a closed tab as the newest; closing the same chat again moves it to the top. */
export function withClosedResearchHubChatTab(
  stack: ResearchHubClosedChatTabs,
  entry: ResearchHubClosedChatTab
): ResearchHubClosedChatTabs {
  const rest = stack.filter((closed) => closed.sessionId !== entry.sessionId)
  return [...rest, entry].slice(-MAX_RESEARCH_HUB_CLOSED_CHAT_TABS)
}

/** Forgets a closed tab once its chat is open again or deleted. */
export function withoutClosedResearchHubChatTab(
  stack: ResearchHubClosedChatTabs,
  sessionId: string
): ResearchHubClosedChatTabs {
  return stack.some((closed) => closed.sessionId === sessionId)
    ? stack.filter((closed) => closed.sessionId !== sessionId)
    : stack
}

/** The stack without these chats: what "Remove from list" and "Clear list" leave in Closed. */
export function withoutClosedResearchHubChatTabs(
  stack: ResearchHubClosedChatTabs,
  sessionIds: ReadonlySet<string>
): ResearchHubClosedChatTabs {
  return stack.some((closed) => sessionIds.has(closed.sessionId))
    ? stack.filter((closed) => !sessionIds.has(closed.sessionId))
    : stack
}

/**
 * Undo for a removal: the stack as it was, in its order, then whatever was closed since. A chat
 * that came back open meanwhile is let go again by the hub, as any open chat is.
 */
export function withRestoredClosedResearchHubChatTabs(
  current: ResearchHubClosedChatTabs,
  before: ResearchHubClosedChatTabs
): ResearchHubClosedChatTabs {
  const kept = new Set(before.map((closed) => closed.sessionId))
  return [...before, ...current.filter((closed) => !kept.has(closed.sessionId))].slice(
    -MAX_RESEARCH_HUB_CLOSED_CHAT_TABS
  )
}

/** Puts a closed tab back at the place it had, or at the end when the strip is shorter now. */
export function reopenResearchHubChatTabIn(
  list: ResearchHubChatTabList,
  entry: ResearchHubClosedChatTab
): ResearchHubChatTabList {
  if (list.includes(entry.sessionId)) {
    return list
  }
  const next = [...list]
  next.splice(Math.max(0, Math.min(next.length, entry.index)), 0, entry.sessionId)
  return next.slice(-MAX_RESEARCH_HUB_CHAT_TABS)
}

/**
 * The newest closed tab that is not open again; null when none is. A closed chat can be opened again
 * from its host, so only a tab that merely left the strip needs its chat to still be there.
 */
export function lastClosedResearchHubChatTab(
  stack: ResearchHubClosedChatTabs,
  live: ReadonlySet<string>,
  open: ReadonlySet<string>
): ResearchHubClosedChatTab | null {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const entry = stack[index]
    if (!open.has(entry.sessionId) && (!entry.hidden || live.has(entry.sessionId))) {
      return entry
    }
  }
  return null
}

function optionalText(entry: object, key: string): string | undefined {
  const value: unknown = key in entry ? Reflect.get(entry, key) : undefined
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** One saved closed tab, or null when it is malformed. */
function parseClosedEntry(entry: unknown): ResearchHubClosedChatTab | null {
  if (!entry || typeof entry !== 'object') {
    return null
  }
  const sessionId = optionalText(entry, 'sessionId')
  const index: unknown = 'index' in entry ? entry.index : undefined
  if (!sessionId || typeof index !== 'number' || !(index >= 0)) {
    return null
  }
  const at: unknown = 'at' in entry ? entry.at : undefined
  const name = optionalText(entry, 'name')
  const agent = optionalText(entry, 'agent')
  return {
    sessionId,
    index: Math.floor(index),
    ...(name ? { name } : {}),
    ...(name && 'renamed' in entry && entry.renamed === true ? { renamed: true as const } : {}),
    ...(agent ? { agent } : {}),
    ...(typeof at === 'number' && Number.isFinite(at) ? { at } : {}),
    ...('hidden' in entry && entry.hidden === true ? { hidden: true as const } : {}),
    ...('untabbed' in entry && entry.untabbed === true ? { untabbed: true as const } : {})
  }
}

/** Saved closed-tab stacks; malformed entries are dropped. */
export function parseResearchHubClosedChatTabs(
  value: unknown
): Record<string, ResearchHubClosedChatTabs> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  const saved: Record<string, ResearchHubClosedChatTabs> = {}
  for (const [key, stack] of Object.entries(value)) {
    if (!Array.isArray(stack)) {
      continue
    }
    const entries: unknown[] = stack
    let kept: ResearchHubClosedChatTabs = []
    for (const entry of entries) {
      const parsed = parseClosedEntry(entry)
      if (parsed) {
        kept = withClosedResearchHubChatTab(kept, parsed)
      }
    }
    saved[key] = kept
  }
  return saved
}
