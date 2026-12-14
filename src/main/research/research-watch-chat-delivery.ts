/**
 * A watch wake-up typed into a structured chat: the composer's own queued send, through the chat
 * host's real admission. Everything the host can answer is sorted into delivered, retry or failed
 * here, so a refusal no retry can change ends the event instead of being retried for a day.
 */

import { createHash } from 'node:crypto'
import type { AgentSessionWireRefusal } from '../../shared/agent-session-wire-refusals'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-registry'
import {
  sendAgentTurn,
  type StructuredSessionTurnOutcome
} from '../runtime/orchestration/send-agent-turn'
import {
  resolveLineageRunningSession,
  type AgentSessionRecordReader
} from '../runtime/orchestration/structured-session-lineage'
import type { ResearchWatchDeliveryResult } from './research-run-watch-delivery'

const STRUCTURED_SEND_BUDGET_MS = 5_000

/**
 * The host's `<13-digit ms>-<32 hex>` operation id for one wake-up of `indices` of a watch.
 *
 * Derived, never random: the same events of the same watch name the same id on every retry, so
 * a retry after a lost answer replays the host's recorded verdict instead of typing it twice.
 */
export function researchWatchOperationId(
  watchId: string,
  indices: readonly number[],
  stampMs: number
): string {
  const stamp = String(Math.max(0, Math.trunc(stampMs))).padStart(13, '0')
  const digest = createHash('sha256')
    .update(`${watchId}:${indices.join('-')}`)
    .digest('hex')
    .slice(0, 32)
  return `${stamp}-${digest}`
}

export type ResearchWatchRefusalVerdict = 'delivered' | 'retry' | 'failed'

/**
 * What a chat's refusal means for the wake-up. The host records only accepted sends, so a refused
 * id is admitted afresh by a retry; only a refusal about the chat itself is final.
 */
export function researchWatchRefusalVerdict(
  refusal: Pick<AgentSessionWireRefusal, 'code' | 'details'>
): ResearchWatchRefusalVerdict {
  const reason = refusal.details?.reason
  switch (refusal.code) {
    case 'agent_session_operation_conflict':
      // The host accepted this id before; the text changed since (a job's newer log lines).
      return reason === 'handoffInFlight' ? 'retry' : 'delivered'
    case 'agent_session_operation_invalid':
    case 'agent_session_operation_expired':
    case 'structured_agent_session_unsupported':
    case 'agent_session_identity_required':
    case 'agent_session_item_revision_stale':
    case 'agent_session_already_resolved':
      return 'failed'
    case 'agent_session_ownership_unknown':
      return reason === 'sessionNotAttached' ||
        reason === 'recordMissing' ||
        reason === 'notResumable'
        ? 'failed'
        : 'retry'
    case 'agent_session_checkpoint_stale':
      return reason === 'recordMissing' ? 'failed' : 'retry'
    case 'agent_session_conflict':
    case 'agent_session_operation_capacity':
    case 'agent_session_operation_unknown':
    case 'agent_session_journal_unreadable':
    case 'execution_owner_reconciling':
    case 'agent_session_owner_restart_failed':
      return 'retry'
  }
}

function refusalResult(refusal: AgentSessionWireRefusal): ResearchWatchDeliveryResult {
  const verdict = researchWatchRefusalVerdict(refusal)
  if (verdict === 'delivered') {
    return { state: 'delivered', detail: 'the chat already took this wake-up' }
  }
  const words = refusal.message ? `: ${refusal.message}` : ''
  return {
    state: verdict,
    detail: `the chat refused it (${refusal.code}${words})`.slice(0, 300)
  }
}

function sentResult(outcome: StructuredSessionTurnOutcome): ResearchWatchDeliveryResult {
  switch (outcome.kind) {
    case 'refused':
      return refusalResult(outcome.refusal)
    case 'queued':
      return { state: 'delivered', detail: 'queued in the chat behind its running turn' }
    case 'sent': {
      const submission = outcome.submission
      if (submission?.dispatchState === 'rejected') {
        // A retry under this id replays the rejection, so it would never reach the agent either.
        const why = submission.reason ? `: ${submission.reason}` : ''
        return { state: 'failed', detail: `the chat's agent rejected it${why}`.slice(0, 300) }
      }
      return {
        state: 'delivered',
        detail:
          submission?.dispatchState === 'pending'
            ? 'sent; the chat is still starting its agent'
            : 'sent'
      }
    }
  }
}

type ChatTarget =
  | { kind: 'send'; sessionId: string; fence: number }
  | { kind: 'answer'; result: ResearchWatchDeliveryResult }

/** The session running the owner's conversation now, following its /clear successors. */
function resolveOwnerChat(store: AgentSessionRecordReader, sessionId: string): ChatTarget {
  const running = resolveLineageRunningSession(store, sessionId)
  if (running.kind === 'unverifiable') {
    return {
      kind: 'answer',
      result: { state: 'failed', detail: `the owner chat is gone: ${running.reason}`.slice(0, 300) }
    }
  }
  const visible = store.getVisibleSessionTabIndex?.()
  if (visible?.present && !visible.sessionIds.includes(running.sessionId)) {
    // Sending would reopen a chat the person closed and run a turn nobody sees.
    return { kind: 'answer', result: { state: 'failed', detail: 'the owner chat was closed' } }
  }
  return { kind: 'send', sessionId: running.sessionId, fence: running.record.lease.runtimeFence }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * `ensureHost` builds this runtime's chat host when nothing has yet: orcad builds it only when a
 * client first asks, and a server with no window attached must still wake its agents.
 */
export async function deliverResearchWatchToChat(
  ensureHost: (() => Promise<void>) | undefined,
  sessionId: string,
  operationId: string,
  text: string
): Promise<ResearchWatchDeliveryResult> {
  if (!getStructuredAgentSessionHost() && ensureHost) {
    await ensureHost().catch((error: unknown) =>
      console.warn('[research-watch] the chat host did not start', error)
    )
  }
  const host = getStructuredAgentSessionHost()
  if (!host) {
    return { state: 'retry', detail: 'the chat host is not running in this runtime' }
  }
  const target = resolveOwnerChat(host.deps.store, sessionId)
  if (target.kind === 'answer') {
    return target.result
  }
  try {
    const outcome = await sendAgentTurn({
      kind: 'structured-session',
      host,
      sessionId: target.sessionId,
      callerKey: `trusted-local:research-watch:${target.sessionId}`,
      budgetMs: STRUCTURED_SEND_BUDGET_MS,
      turn: {
        body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text }] },
        operationId,
        expectedRuntimeFence: target.fence,
        delivery: 'queue'
      }
    })
    return sentResult(outcome)
  } catch (error) {
    return { state: 'retry', detail: errorText(error).slice(0, 300) }
  }
}
