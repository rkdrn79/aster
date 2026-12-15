import type { PhoneSession } from '../phone-sessions'
import type { PhoneInboxEntry } from './phone-inbox-model'

/** Where "ask the agent" takes the person. */
export type PhoneInboxChatRoute =
  /** An open agent chat of the item's workspace, on the server the phone is driving. */
  | { kind: 'session'; session: PhoneSession }
  /** No chat to land in: the New agent form, with the reply prefilled. */
  | { kind: 'new-agent'; worktreeId: string }
  /** The item belongs to a server the phone is not driving; the app must switch to it first. */
  | { kind: 'other-server'; hostId: string; hostName: string }

/** What the helper reads and does, injected so it stays free of React and the stores. */
export type PhoneInboxChatDeps = {
  /** The server the phone's workspaces and chats belong to. */
  activeHostId: string | null
  sessions: readonly PhoneSession[]
  /** The agent session id a phone session carries, for matching a hook notice's agent. */
  sessionIdOf: (session: PhoneSession) => string | null
  /** Puts the reply in the session's composer, unsent; a terminal has none, so it does nothing. */
  prefillComposer: (session: PhoneSession, prompt: string) => void
  openSession: (session: PhoneSession) => void
  pushNewAgent: (worktreeId: string, prompt: string) => void
  closeSheet: () => void
}

/**
 * The chat an item's reply belongs in. A hook notice names its agent (`agentSessionId`, else the
 * `paneKey` of its terminal); other kinds go to the workspace's most urgent running agent chat,
 * which is the first one the sessions list holds. Without one the person starts a new agent.
 */
export function planPhoneInboxChat(
  entry: PhoneInboxEntry,
  deps: Pick<PhoneInboxChatDeps, 'activeHostId' | 'sessions' | 'sessionIdOf'>
): PhoneInboxChatRoute {
  if (deps.activeHostId !== entry.hostId) {
    return { kind: 'other-server', hostId: entry.hostId, hostName: entry.hostName }
  }
  const { item } = entry
  const inWorkspace = deps.sessions.filter(
    (session) => session.worktreeId === item.worktreeId && session.running
  )
  if (item.kind === 'escalation') {
    const { agentSessionId, paneKey } = item.ref
    const named = inWorkspace.find(
      (session) =>
        (agentSessionId !== null && deps.sessionIdOf(session) === agentSessionId) ||
        (paneKey !== null && (paneKey === session.tabId || paneKey.startsWith(`${session.tabId}:`)))
    )
    if (named) {
      return { kind: 'session', session: named }
    }
  }
  const chat = inWorkspace.find((session) => session.contentType === 'agent-session')
  return chat
    ? { kind: 'session', session: chat }
    : { kind: 'new-agent', worktreeId: item.worktreeId }
}

/**
 * Takes the person to the chat of `route` with the reply waiting: the session with `prompt` in its
 * composer (not sent), or the New agent form with it, and closes the sheet. An item on another server moves nothing;
 * the sheet offers "Open on <server>" instead.
 */
export function runPhoneInboxChat(
  route: PhoneInboxChatRoute,
  prompt: string,
  deps: Pick<PhoneInboxChatDeps, 'prefillComposer' | 'openSession' | 'pushNewAgent' | 'closeSheet'>
): void {
  if (route.kind === 'other-server') {
    return
  }
  deps.closeSheet()
  if (route.kind === 'session') {
    deps.prefillComposer(route.session, prompt)
    deps.openSession(route.session)
    return
  }
  deps.pushNewAgent(route.worktreeId, prompt)
}

/** Plans and runs in one step, returning the route taken. */
export function openPhoneInboxChat(
  entry: PhoneInboxEntry,
  prompt: string,
  deps: PhoneInboxChatDeps
): PhoneInboxChatRoute {
  const route = planPhoneInboxChat(entry, deps)
  runPhoneInboxChat(route, prompt, deps)
  return route
}
