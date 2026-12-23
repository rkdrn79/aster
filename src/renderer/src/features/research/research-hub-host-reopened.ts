import { useAppStore } from '@/store'
import { structuredAgentSessionRetirementPending } from '@/runtime/structured-agent-session-tab-retirement'
import { WEB_SESSION_CLOSE_INTENT_TTL_MS } from '@/runtime/web-session-close-intent'
import { researchChatSessionTabs } from './research-chat-session-tabs'
import { researchHubClosingChats } from './research-hub-chat-close'
import {
  researchHubChatTabList,
  saveResearchHubChatTabs,
  useResearchHubChatTabs
} from './research-hub-chat-tabs'
import {
  reopenResearchHubChatTabIn,
  type ResearchHubChatTabList,
  type ResearchHubClosedChatTabs
} from './research-hub-chat-tabs-model'
import { parseResearchHubChatKey, type ResearchHubScope } from './research-hub-scope'

// The host says which chats are open. A chat this window closed on its host that the host lists
// again was opened again (a reopen that raced its close, a Closed click or a link answered late,
// the phone), so it goes back to its place on the strip instead of staying under Closed. This runs
// on startup and after every session-tabs sync, for every project, so a chat a host shows again
// reappears without the person doing anything.

/** How long after a close its host may still list the chat while the close is being answered. */
export const RESEARCH_HUB_CLOSE_SETTLE_MS = WEB_SESSION_CLOSE_INTENT_TTL_MS
/** How soon to look again at a chat whose close is still under way. */
const SETTLING_RECHECK_MS = 2_000

export type ResearchHubHostReopened = {
  /** The strip with those chats back in their places; the same list when none came back. */
  strip: ResearchHubChatTabList
  /** When to look again at a close too recent to judge; null when there is none. */
  recheckInMs: number | null
}

/**
 * The strip with every chat its host lists again put back. Only chats this window closed on their
 * host count (they carry `at`): not a 1.4.1 hide, which the upgrade settles; not a tab that only left
 * the strip (`hidden`), as its host keeps listing it; not one closed from the sidebar while it was
 * not a tab, which the sidebar lists as open anyway; not one whose close is still under way.
 */
export function researchHubStripWithHostReopened(input: {
  strip: ResearchHubChatTabList
  closed: ResearchHubClosedChatTabs
  /** The chats the project's host lists as open now. */
  listed: ReadonlySet<string>
  /** A close of the chat is still under way here. */
  settling: (sessionId: string) => boolean
  now: number
}): ResearchHubHostReopened {
  let strip = input.strip
  let recheckInMs: number | null = null
  const recheck = (ms: number): void => {
    recheckInMs = recheckInMs === null ? ms : Math.min(recheckInMs, ms)
  }
  for (const entry of input.closed) {
    if (
      entry.at === undefined ||
      entry.hidden ||
      entry.untabbed ||
      strip.includes(entry.sessionId) ||
      !input.listed.has(entry.sessionId)
    ) {
      continue
    }
    const age = input.now - entry.at
    if (input.settling(entry.sessionId) || age < RESEARCH_HUB_CLOSE_SETTLE_MS) {
      recheck(Math.max(SETTLING_RECHECK_MS, RESEARCH_HUB_CLOSE_SETTLE_MS - age))
      continue
    }
    strip = reopenResearchHubChatTabIn(strip, entry)
  }
  return { strip, recheckInMs }
}

export type ResearchHubHostReopenedDeps = {
  /** The chats a project's host lists now; null while this window holds none of its tabs. */
  listed: (scope: ResearchHubScope) => ReadonlySet<string> | null
  settling: (sessionId: string) => boolean
  now: () => number
}

function listedNow(scope: ResearchHubScope): ReadonlySet<string> | null {
  const state = useAppStore.getState()
  const tabs = state.unifiedTabsByWorktree[scope.workspaceId]
  if (!tabs) {
    return null
  }
  return new Set(researchChatSessionTabs(state, tabs, scope.hostId).map((tab) => tab.entityId))
}

const defaultDeps: ResearchHubHostReopenedDeps = {
  listed: listedNow,
  settling: (sessionId) =>
    researchHubClosingChats().has(sessionId) || structuredAgentSessionRetirementPending(sessionId),
  now: () => Date.now()
}

/** Puts back every project's chats its host lists again; returns when to look again, if ever. */
export function settleResearchHubHostReopens(
  deps: ResearchHubHostReopenedDeps = defaultDeps
): number | null {
  let recheckInMs: number | null = null
  for (const [key, closed] of Object.entries(useResearchHubChatTabs.getState().closed)) {
    const scope = parseResearchHubChatKey(key)
    const listed = scope && closed.length > 0 ? deps.listed(scope) : null
    if (!scope || !listed) {
      continue
    }
    const strip = researchHubChatTabList(scope) ?? []
    const next = researchHubStripWithHostReopened({
      strip,
      closed,
      listed,
      settling: deps.settling,
      now: deps.now()
    })
    if (next.strip !== strip) {
      saveResearchHubChatTabs(scope, next.strip)
    }
    if (next.recheckInMs !== null) {
      recheckInMs =
        recheckInMs === null ? next.recheckInMs : Math.min(recheckInMs, next.recheckInMs)
    }
  }
  return recheckInMs
}

let following = false
let recheck: ReturnType<typeof setTimeout> | null = null

function settleAndSchedule(): void {
  if (recheck) {
    clearTimeout(recheck)
    recheck = null
  }
  const wait = settleResearchHubHostReopens()
  if (wait !== null) {
    recheck = setTimeout(settleAndSchedule, wait)
  }
}

/** Starts the check above once per window: now, after each sync, and after each close or reopen. */
export function followResearchHubHostReopens(): void {
  if (following || typeof window === 'undefined') {
    return
  }
  following = true
  useAppStore.subscribe((state, previous) => {
    if (state.unifiedTabsByWorktree !== previous.unifiedTabsByWorktree) {
      settleAndSchedule()
    }
  })
  useResearchHubChatTabs.subscribe((state, previous) => {
    if (state.closed !== previous.closed) {
      settleAndSchedule()
    }
  })
  settleAndSchedule()
}
