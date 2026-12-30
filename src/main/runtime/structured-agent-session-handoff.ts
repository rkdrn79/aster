// Hand a long structured chat off: the same chat, tab and transcript go on in a fresh provider
// session. A /clear with a handoff mark resets the provider context and writes the "Handed off"
// divider, which the transcript does not cut at; the seed message then starts the fresh session
// with the state brief and, when nothing answered it, the person's last request verbatim.

import { randomBytes } from 'node:crypto'
import {
  estimateAgentSessionSeedTokens,
  type AgentSessionHandoffMark,
  type AgentSessionHandOffResult
} from '../../shared/agent-session-handoff'
import { computeAgentSessionPayloadFingerprint } from '../../shared/agent-session-mutation-envelope'
import type { AgentSessionWireRefusal } from '../../shared/agent-session-wire-refusals'
import { selectStructuredAgentContextUsage } from '../../shared/structured-agent-session-context-usage'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import type { StructuredAgentSessionCaller } from '../native-chat/agent-session-wire/structured-agent-session-host-types'
import { agentSessionPinnedLaunchDirectory } from './agent-session-record-launch-directory'
import { sendAgentTurn } from './orchestration/send-agent-turn'
import {
  buildHandoffBrief,
  type HandoffBrief,
  type HandoffBriefInput
} from './structured-agent-session-handoff-brief'
import { composeHandoffSeed, readHandoffRequests } from './structured-agent-session-handoff-seed'

/** Refusals that mean "not now": work in flight the person can see. */
const BUSY_REASONS = new Set([
  'turnActive',
  'promptPending',
  'backgroundTasksRunning',
  'messagesUnsettled',
  'conversationCommandInFlight',
  'handoffInFlight',
  'rewindUnconfirmed'
])

export type StructuredAgentSessionHandoffHost = Pick<
  StructuredAgentSessionHost,
  'conversationCommand' | 'journalSnapshot' | 'send' | 'waitForSendSettlement' | 'deps'
>

export type StructuredAgentSessionHandoffDeps = {
  /** This runtime's research watches; null where none are readable. */
  readWatches?: () => Promise<readonly unknown[] | null>
  buildBrief?: (input: HandoffBriefInput) => Promise<HandoffBrief>
  now?: () => number
}

export type StructuredAgentSessionHandoffRequest = {
  sessionId: string
  trigger: AgentSessionHandoffMark['trigger']
  /** The person's words to carry verbatim; read from the chat when absent. */
  request?: string
}

/** A host-made operation id, time-ordered like a client's. */
export function chatPolicyOperationId(now: number): string {
  return `${String(Math.max(0, Math.trunc(now))).padStart(13, '0')}-${randomBytes(16).toString('hex')}`
}

/** A refused clear or compaction: `busy` while work the person can see is in flight. */
export function chatCommandRefusal(refusal: AgentSessionWireRefusal): {
  reason: 'busy' | 'refused'
  detail: string
} {
  const reason: unknown = refusal.details ? Reflect.get(refusal.details, 'reason') : undefined
  return {
    reason: typeof reason === 'string' && BUSY_REASONS.has(reason) ? 'busy' : 'refused',
    detail: refusal.message
  }
}

/** The folder the chat's agent runs in, on this host; null when it cannot be resolved here. */
export async function structuredChatDirectory(
  host: Pick<StructuredAgentSessionHost, 'deps'>,
  sessionId: string
): Promise<string | null> {
  const record = host.deps.store.getRecord(sessionId)
  if (!record) {
    return null
  }
  const pinned = agentSessionPinnedLaunchDirectory(record)
  if (pinned !== undefined) {
    return pinned
  }
  return (
    (await host.deps.resolveWorkspacePath?.(record.location.workspaceId).catch(() => null)) ?? null
  )
}

/** The handoff, start to seed. A caller holds no session lock: the clear and the send take theirs. */
export async function handOffStructuredAgentSession(
  host: StructuredAgentSessionHandoffHost,
  caller: StructuredAgentSessionCaller,
  request: StructuredAgentSessionHandoffRequest,
  deps: StructuredAgentSessionHandoffDeps = {}
): Promise<AgentSessionHandOffResult> {
  const { sessionId } = request
  const now = deps.now ?? Date.now
  const record = host.deps.store.getRecord(sessionId)
  if (!record) {
    return { handedOff: false, reason: 'not-found' }
  }
  const { items } = await host.journalSnapshot(sessionId)
  const usage = selectStructuredAgentContextUsage(items)
  const requests = readHandoffRequests(items)
  const watches = deps.readWatches ? await deps.readWatches().catch(() => null) : null
  const brief = await (deps.buildBrief ?? buildHandoffBrief)({
    directory: await structuredChatDirectory(host, sessionId),
    ...(requests.last?.answered && requests.last.fromPerson
      ? { lastUserRequest: requests.last.text }
      : {}),
    watches
  })
  const seed = composeHandoffSeed({
    brief: brief.markdown,
    requests,
    ...(request.request ? { request: request.request } : {})
  })
  const mark: AgentSessionHandoffMark = {
    beforeTokens: usage ? usage.usedTokens : null,
    seedTokens: estimateAgentSessionSeedTokens(seed),
    brief: brief.kind,
    trigger: request.trigger
  }
  const fields = { command: 'clear' as const }
  const cleared = await host.conversationCommand(caller, {
    command: 'clear',
    handoff: mark,
    envelope: {
      sessionId,
      clientOperationId: chatPolicyOperationId(now()),
      expectedRuntimeFence: record.lease.runtimeFence,
      payloadFingerprint: computeAgentSessionPayloadFingerprint({
        method: 'agentSession.conversationCommand',
        sessionId,
        fields
      })
    }
  })
  if (!cleared.ok) {
    return { handedOff: false, ...chatCommandRefusal(cleared.refusal) }
  }
  const fence = host.deps.store.getRecord(sessionId)?.lease.runtimeFence ?? cleared.fence
  const sent = await sendAgentTurn({
    kind: 'structured-session',
    host,
    sessionId,
    callerKey: caller.callerKey,
    turn: {
      body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: seed }] },
      operationId: chatPolicyOperationId(now()),
      expectedRuntimeFence: fence,
      delivery: 'now'
    }
  })
  if (sent.kind === 'refused') {
    // The context is already fresh; the person's next message starts the session without a brief.
    console.warn('[chat-handoff] the seed was refused', sessionId, sent.refusal.message)
    return { handedOff: true, mark, seedClientMessageId: null }
  }
  return { handedOff: true, mark, seedClientMessageId: sent.clientMessageId }
}
