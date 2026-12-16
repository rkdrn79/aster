/**
 * The hub's open chat tabs: the session ids of the chats a person has open, in strip order. A tab
 * only shows a chat; closing it hides the chat from the strip and never deletes it.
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

/** A closed tab, remembered so ⌘⇧T or the toast's Undo puts it back where it was. */
export type ResearchHubClosedChatTab = { sessionId: string; index: number }
export type ResearchHubClosedChatTabs = readonly ResearchHubClosedChatTab[]

/** How many closed tabs a project remembers; older ones are forgotten. */
export const MAX_RESEARCH_HUB_CLOSED_CHAT_TABS = 10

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

/** The newest closed tab whose chat still exists and is not open again; null when none is. */
export function lastClosedResearchHubChatTab(
  stack: ResearchHubClosedChatTabs,
  live: ReadonlySet<string>,
  open: ReadonlySet<string>
): ResearchHubClosedChatTab | null {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const entry = stack[index]
    if (live.has(entry.sessionId) && !open.has(entry.sessionId)) {
      return entry
    }
  }
  return null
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
      if (!entry || typeof entry !== 'object') {
        continue
      }
      const sessionId = 'sessionId' in entry ? entry.sessionId : undefined
      const index = 'index' in entry ? entry.index : undefined
      if (typeof sessionId === 'string' && sessionId && typeof index === 'number' && index >= 0) {
        kept = withClosedResearchHubChatTab(kept, { sessionId, index: Math.floor(index) })
      }
    }
    saved[key] = kept
  }
  return saved
}
