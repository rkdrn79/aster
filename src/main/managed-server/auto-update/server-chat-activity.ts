/**
 * Which chats on a managed server an update would cut, and continuing the ones it did cut.
 *
 * The chat agents (Claude, Codex) run as children of orcad, and their supervisor ends them a few
 * seconds after orcad exits. A chat that was idle loses nothing: its next message starts the
 * provider again on the same Claude session or Codex thread. A reply in progress is cut; the new
 * orcad marks that turn as stopped by Orca, and `agentSession.continueInterrupted` carries it on.
 * A chat whose turn ended while its background shells or subagents still run is not idle either:
 * those die with the provider, and the agent waits to be woken by work that will never report.
 * Every method used here is one the outgoing (older) server already answers.
 */
import type {
  AgentSessionBackgroundTask,
  AgentSessionHistoryResult,
  AgentSessionStatusSummary
} from '../../../shared/agent-session-wire'
import type { AgentChildWorkView } from '../../../shared/agent-status-child-work-view'
import { decodeAgentChildWorkViews } from '../../../shared/agent-status-child-work-view-wire'
import { latestNativeChatOrcaStopCut } from '../../../shared/native-chat-orca-stop-cut'

/** What an idle-looking chat still waits on. Shells and subagents die with the update; a research
 *  watch is saved on the host and keeps checking under the new server. */
export type ServerChatBackgroundWork = { tasks: number; subagents: number; watches: number }

export type ServerChatActivity = {
  /** Chats with a reply in progress, or a live agent waiting on the user mid-reply. */
  busy: { sessionId: string; agent: string }[]
  /** Chats whose turn ended but that wait on background work they started. */
  waiting: ({ sessionId: string; agent: string } & ServerChatBackgroundWork)[]
  /** Every chat, working or not, whose live shells or subagents a stop would end. */
  background: string[]
  /** Chats that moved shortly before the probe: a send can start one between probe and stop. */
  recent: string[]
}

/** A reply started this close to the stop may not show as working yet. */
export const RECENT_CHAT_WINDOW_MS = 60_000

const RUNNING_CHILD_STATES: ReadonlySet<string> = new Set([
  'working',
  'monitoring',
  'waiting',
  'blocked'
])

function isSubagentKind(kind: string): boolean {
  return kind === 'agent' || kind === 'workflow'
}

/** Live shells and subagents of a chat whose provider still runs on the host. Settled rows and
 *  `unverifiable` ones (the provider ended under them) are not running work. */
export function liveBackgroundWork(
  session: Pick<AgentSessionStatusSummary, 'hostExecutionOwned' | 'children' | 'backgroundTasks'>
): { tasks: number; subagents: number } {
  const counts = { tasks: 0, subagents: 0 }
  // Why the provider must run: shells and subagents are its children, so none outlive it.
  if (session.hostExecutionOwned !== true) {
    return counts
  }
  // A newer host's child views say live or settled; an older host's task rows are all live.
  const rows: readonly Pick<AgentChildWorkView | AgentSessionBackgroundTask, 'kind' | 'state'>[] =
    decodeAgentChildWorkViews(session.children)?.filter((child) => child.membership === 'live') ??
    session.backgroundTasks ??
    []
  for (const row of rows) {
    // An older host's row without a state is live by its kind.
    if (row.state !== undefined && !RUNNING_CHILD_STATES.has(row.state)) {
      continue
    }
    if (isSubagentKind(row.kind)) {
      counts.subagents += 1
    } else {
      counts.tasks += 1
    }
  }
  return counts
}

export function summarizeChatActivity(
  sessions: readonly AgentSessionStatusSummary[],
  now: number,
  /** Active research watches that wake a chat, counted by its session id. */
  watchesByChat: ReadonlyMap<string, number> = new Map()
): ServerChatActivity {
  const busy: ServerChatActivity['busy'] = []
  const waiting: ServerChatActivity['waiting'] = []
  const background: string[] = []
  const recent: string[] = []
  for (const session of sessions) {
    const live = session.hostExecutionOwned === true
    const agent = String(session.agent)
    const work = {
      ...liveBackgroundWork(session),
      watches: watchesByChat.get(session.sessionId) ?? 0
    }
    if (work.tasks > 0 || work.subagents > 0) {
      background.push(session.sessionId)
    }
    if (
      session.status === 'working' ||
      (live && session.status === 'attention') ||
      (live && session.hostExecutionPhase === 'starting')
    ) {
      busy.push({ sessionId: session.sessionId, agent })
      continue
    }
    if (work.tasks > 0 || work.subagents > 0 || work.watches > 0) {
      waiting.push({ sessionId: session.sessionId, agent, ...work })
    }
    if (now - session.updatedAt <= RECENT_CHAT_WINDOW_MS) {
      recent.push(session.sessionId)
    }
  }
  return { busy, waiting, background, recent }
}

/** Whether every chat holding the update waits only on research watches. A watch is saved on the
 *  host and checks again under the new server, so an update loses nothing such a chat waits on. */
export function onlyWatchesWait(activity: ServerChatActivity): boolean {
  return (
    activity.busy.length === 0 &&
    activity.waiting.length > 0 &&
    activity.waiting.every((chat) => chat.tasks === 0 && chat.subagents === 0)
  )
}

export type ServerChatCaller = {
  /** The host's status snapshot; rejects when the server cannot be reached. */
  statusSnapshot: () => Promise<AgentSessionStatusSummary[]>
  call: (method: string, params: unknown) => Promise<unknown>
}

const WATCH_OWNER_CHAT = /^chat (\S+)$/

/** Active watches that wake a chat, from the host's own list; a host that cannot list them (an
 *  older build) reports none rather than holding its update forever. */
export async function readChatWatches(caller: ServerChatCaller): Promise<Map<string, number>> {
  const byChat = new Map<string, number>()
  let answer: unknown
  try {
    answer = await caller.call('researchRun.watchList', {})
  } catch (error) {
    console.warn('[server-auto-update] Could not list research watches:', error)
    return byChat
  }
  const watches: unknown =
    typeof answer === 'object' && answer ? Reflect.get(answer, 'watches') : null
  for (const watch of Array.isArray(watches) ? watches : []) {
    if (typeof watch !== 'object' || watch === null) {
      continue
    }
    const owner: unknown = Reflect.get(watch, 'owner')
    const match = typeof owner === 'string' ? WATCH_OWNER_CHAT.exec(owner) : null
    if (
      match &&
      Reflect.get(watch, 'state') === 'active' &&
      Reflect.get(watch, 'notify') === 'self'
    ) {
      byChat.set(match[1], (byChat.get(match[1]) ?? 0) + 1)
    }
  }
  return byChat
}

export async function readServerChatActivity(
  caller: ServerChatCaller,
  now: number
): Promise<ServerChatActivity | null> {
  let sessions: AgentSessionStatusSummary[]
  try {
    sessions = await caller.statusSnapshot()
  } catch {
    // Unreachable is not idle: an update must not assume nothing runs on a host it cannot see.
    return null
  }
  return summarizeChatActivity(sessions, now, await readChatWatches(caller))
}

const HISTORY_TAIL = 60

/** The page's shape as far as finding the cut needs; the rows themselves come from the host. */
function isHistoryResult(value: unknown): value is Pick<AgentSessionHistoryResult, 'page'> {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const page: unknown = Reflect.get(value, 'page')
  return (
    typeof page === 'object' &&
    page !== null &&
    Array.isArray(Reflect.get(page, 'items')) &&
    Array.isArray(Reflect.get(page, 'submissions'))
  )
}

/**
 * Continues each chat whose latest turn an Orca stop cut, among those the update may have cut.
 * The host re-checks the cut under the session lock, so a chat continued from elsewhere first
 * sends nothing twice. Returns the chats it continued.
 */
export async function continueChatsCutByUpdate(
  caller: ServerChatCaller,
  sessionIds: readonly string[]
): Promise<string[]> {
  const continued: string[] = []
  for (const sessionId of new Set(sessionIds)) {
    try {
      const history = await caller.call('agentSession.history', {
        sessionId,
        direction: 'tail',
        limit: HISTORY_TAIL
      })
      const cut = isHistoryResult(history)
        ? latestNativeChatOrcaStopCut(history.page.items, history.page.submissions)
        : null
      if (!cut) {
        continue
      }
      const answer = await caller.call('agentSession.continueInterrupted', {
        sessionId,
        turnItemId: cut.turnItemId
      })
      const outcome = typeof answer === 'object' && answer ? Reflect.get(answer, 'outcome') : null
      if (outcome === 'continued' || outcome === 'pending') {
        continued.push(sessionId)
      }
    } catch (error) {
      console.warn(`[server-auto-update] Could not continue chat ${sessionId}:`, error)
    }
  }
  return continued
}
