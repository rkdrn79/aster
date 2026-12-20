// One `agentSession.send` request and what its answer proves. Everything before the request is
// local or read-only, so a send stopped there never went out.

import type {
  AgentJournalCursor,
  AgentJournalSubmission
} from '../../../../shared/agent-session-journal-types'
import type {
  AgentSessionHistoryResult,
  AgentSessionMutationResult,
  AgentSessionSendResult
} from '../../../../shared/agent-session-wire'
import {
  agentSessionWriteNoticeParts,
  agentSessionWriteNotDoneParts
} from '../../../../shared/agent-session-refusal-notice'
import type { AgentSessionWriteNoticePart } from '../../../../shared/agent-session-write-notice-copy'
import { structuredAgentSessionMessageSendMutation } from '../../../../shared/structured-agent-session-send-mutation'
import {
  structuredAgentSessionSendEvidence,
  type StructuredAgentSessionSendAnswer,
  type StructuredAgentSessionSendEvidence
} from '../../../../shared/structured-agent-session-send-evidence'
import { ensureRuntimeEnvironmentCompatible } from '@/runtime/runtime-rpc-client'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import { RuntimeRpcCallError } from '@/runtime/runtime-rpc-result'
import { RUNTIME_RPC_QUEUE_OVERLOAD_CODE } from '../../../../shared/remote-runtime-client-error-classification'
import { isRuntimeCompatBlockError } from '@/runtime/runtime-protocol-compat'
import {
  agentSessionThrownFailure,
  readAgentSessionErrorRefusal,
  type AgentSessionWriteFailure
} from '../../../../shared/agent-session-write-failure'
import { callStructuredAgentSession } from '@/runtime/structured-agent-session-client'
import type { StructuredAgentSessionPendingSend } from './structured-agent-session-pending-sends'

const fences = new Map<string, number>()

/** The fence the session's host serves, as its subscription or launch receipt last reported. */
export function noteStructuredAgentSessionFence(sessionId: string, fence: number | null): void {
  if (fence !== null) {
    fences.set(sessionId, fence)
  }
}

export function forgetStructuredAgentSessionFence(sessionId: string): void {
  fences.delete(sessionId)
}

export function resetStructuredAgentSessionFencesForTests(): void {
  fences.clear()
}

async function knownFence(target: RuntimeClientTarget, sessionId: string): Promise<number | null> {
  const known = fences.get(sessionId)
  if (known !== undefined) {
    return known
  }
  // Current hosts ignore it; an older host checks it, so read the one it serves now.
  const history = await callStructuredAgentSession<AgentSessionHistoryResult>(
    target,
    'agentSession.history',
    { sessionId, direction: 'tail', limit: 1 },
    { lane: 'interactive' }
  )
  const fence = history.page.fence ?? (!history.ok ? history.fence : undefined)
  if (typeof fence !== 'number') {
    return null
  }
  fences.set(sessionId, fence)
  return fence
}

export type StructuredAgentSessionSendAttempt =
  | {
      kind: 'answered'
      evidence: StructuredAgentSessionSendEvidence
      /** The host's row, when its answer carried one. */
      submission: AgentJournalSubmission | null
      cursor: AgentJournalCursor | null
      /** The refusal a thrown answer carried: what the host said, though it proves nothing. */
      thrownRefusal: AgentSessionWriteFailure | null
      /** The host holds it as a card on its queue. */
      queued: boolean
      /** A thrown answer's RPC code, for the trace. */
      thrownCode?: string
    }
  /** It failed before its request went out, so nothing was sent: why, in the composer's words, and
   *  the code that said so, for the trace. */
  | { kind: 'not-sent'; parts: AgentSessionWriteNoticePart[]; code?: string }

const NOT_SENT = agentSessionWriteNotDoneParts('composer-send')

/** The code a remote call gets when its environment's pairing or identity changed under it. */
const RUNTIME_ENVIRONMENT_CHANGED = 'runtime_environment_changed'

/** This computer's queue for the server was full, so the request never left it. */
function turnedAwayByBusyQueue(error: unknown): boolean {
  return error instanceof RuntimeRpcCallError && error.code === RUNTIME_RPC_QUEUE_OVERLOAD_CODE
}

/** What a failure before the request says: this client and the server can't talk, the server is
 *  too busy to take it yet, what the host refused, that Orca couldn't reach it, or only that
 *  nothing was sent. */
function notSentParts(error: unknown): AgentSessionWriteNoticePart[] {
  if (isRuntimeCompatBlockError(error) && error instanceof Error) {
    return [{ text: error.message }, 'notDoneSend']
  }
  if (turnedAwayByBusyQueue(error)) {
    return ['serverBusy']
  }
  const rpcCode = error instanceof RuntimeRpcCallError ? error.code : undefined
  return readAgentSessionErrorRefusal(error)
    ? agentSessionWriteNoticeParts(agentSessionThrownFailure(error, rpcCode), 'composer-send')
    : ['unreachable', ...NOT_SENT]
}

/** Null when the send was abandoned (a Stop, its deadline, the journal settling it) meanwhile. */
export async function attemptStructuredAgentSessionSend(args: {
  entry: StructuredAgentSessionPendingSend
  target: RuntimeClientTarget
  /** Right before the request goes out. */
  beforeIssue: () => void
  abandoned: () => boolean
}): Promise<StructuredAgentSessionSendAttempt | null> {
  const { entry, target } = args
  let fence: number | null
  try {
    if (target.kind === 'environment') {
      await ensureRuntimeEnvironmentCompatible(target.environmentId)
    }
    fence = await knownFence(target, entry.sessionId)
  } catch (error) {
    return args.abandoned()
      ? null
      : {
          kind: 'not-sent',
          parts: notSentParts(error),
          ...(error instanceof RuntimeRpcCallError ? { code: error.code } : {})
        }
  }
  if (args.abandoned()) {
    return null
  }
  if (fence === null) {
    return { kind: 'not-sent', parts: NOT_SENT }
  }
  args.beforeIssue()
  const params = structuredAgentSessionMessageSendMutation({
    sessionId: entry.sessionId,
    clientOperationId: entry.clientMessageId,
    expectedRuntimeFence: fence,
    body: entry.body,
    ...(entry.delivery ? { delivery: entry.delivery } : {}),
    ...(entry.options ? { options: entry.options } : {}),
    ...(entry.usageLimitContinuationOfTurnItemId
      ? { usageLimitContinuationOfTurnItemId: entry.usageLimitContinuationOfTurnItemId }
      : {})
  })
  type SendAnswer = AgentSessionMutationResult<AgentSessionSendResult>
  let answer: StructuredAgentSessionSendAnswer
  try {
    // Checked above, so the request goes out now or not at all.
    const result =
      target.kind === 'environment'
        ? await callStructuredAgentSession<SendAnswer>(target, 'agentSession.send', params, {
            skipCompatibilityCheck: true
          })
        : await callStructuredAgentSession<SendAnswer>(target, 'agentSession.send', params)
    answer = { kind: 'result', result }
  } catch (error) {
    // This window answers it before forwarding anything (the server was re-paired, as a managed
    // server's update does, or its queue here was full), so the request never went out.
    if (
      error instanceof RuntimeRpcCallError &&
      (error.code === RUNTIME_ENVIRONMENT_CHANGED || turnedAwayByBusyQueue(error))
    ) {
      return args.abandoned()
        ? null
        : { kind: 'not-sent', parts: notSentParts(error), code: error.code }
    }
    answer = {
      kind: 'thrown',
      error,
      rpcCode: error instanceof RuntimeRpcCallError ? error.code : undefined
    }
  }
  if (args.abandoned()) {
    return null
  }
  const value = answer.kind === 'result' && answer.result.ok ? answer.result.value : null
  return {
    kind: 'answered',
    evidence: structuredAgentSessionSendEvidence(answer),
    submission: value && 'submission' in value ? value.submission : null,
    cursor: answer.kind === 'result' && answer.result.ok ? answer.result.cursor : null,
    thrownRefusal:
      answer.kind === 'thrown' && readAgentSessionErrorRefusal(answer.error)
        ? agentSessionThrownFailure(answer.error, answer.rpcCode)
        : null,
    queued: value !== null && 'queued' in value,
    ...(answer.kind === 'thrown'
      ? {
          thrownCode:
            answer.rpcCode ?? (answer.error instanceof Error ? answer.error.name : 'thrown')
        }
      : {})
  }
}
