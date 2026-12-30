// Aster's summary of a long chat, in place: the agent's own compaction, sent as the chat's `/compact`
// with a focus on what the conversation itself holds. The command is refused while a turn, a prompt,
// a subagent or a background task is in flight, so it only ever starts between turns. The research
// state brief rides on the agent's own compaction hooks (PreCompact, SessionStart compact).

import {
  LONG_CHAT_COMPACT_FOCUS,
  type AgentSessionAutoCompactMark,
  type AgentSessionCompactRequest
} from '../../shared/agent-session-auto-compact'
import { computeAgentSessionPayloadFingerprint } from '../../shared/agent-session-mutation-envelope'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import type { StructuredAgentSessionCaller } from '../native-chat/agent-session-wire/structured-agent-session-host-types'
import { chatCommandRefusal, chatPolicyOperationId } from './structured-agent-session-handoff'

export type StructuredAgentSessionAutoCompactHost = Pick<
  StructuredAgentSessionHost,
  'conversationCommand' | 'deps'
>

export type AgentSessionAutoCompactResult =
  | { compacted: true }
  | { compacted: false; reason: 'busy' | 'refused' | 'not-found'; detail?: string }

/** Whether the chat's agent summarizes on request; without it a long chat is left to the agent. */
export function structuredChatCanCompact(
  host: Pick<StructuredAgentSessionHost, 'deps'>,
  sessionId: string
): boolean {
  const record = host.deps.store.getRecord(sessionId)
  return record !== null && host.deps.agents.capabilities(record.provider)?.compact === true
}

/** Starts the summary: answered once the agent took the command, not when it finished. */
export async function compactStructuredAgentSession(
  host: StructuredAgentSessionAutoCompactHost,
  caller: StructuredAgentSessionCaller,
  request: { sessionId: string; mark: AgentSessionAutoCompactMark },
  now: () => number = Date.now
): Promise<AgentSessionAutoCompactResult> {
  const { sessionId } = request
  const record = host.deps.store.getRecord(sessionId)
  if (!record) {
    return { compacted: false, reason: 'not-found' }
  }
  const compaction: AgentSessionCompactRequest = {
    instructions: LONG_CHAT_COMPACT_FOCUS,
    auto: request.mark
  }
  const answer = await host.conversationCommand(caller, {
    command: 'compact',
    compaction,
    envelope: {
      sessionId,
      clientOperationId: chatPolicyOperationId(now()),
      expectedRuntimeFence: record.lease.runtimeFence,
      payloadFingerprint: computeAgentSessionPayloadFingerprint({
        method: 'agentSession.conversationCommand',
        sessionId,
        fields: { command: 'compact' }
      })
    }
  })
  if (!answer.ok) {
    return { compacted: false, ...chatCommandRefusal(answer.refusal) }
  }
  // `unknown` may still run (a start in progress); only a stated failure means it did not.
  return answer.value.state === 'completed' && answer.value.error !== undefined
    ? { compacted: false, reason: 'refused', detail: answer.value.error }
    : { compacted: true }
}
