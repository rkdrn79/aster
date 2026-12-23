// What each of the structured chat's own messages says under it about its delivery. Derived from
// the sender's in-memory sends and the host's rows on every render, never stored.

import type { AgentSessionFailureFact } from '../../../../shared/agent-session-failure'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session-journal-item-key'
import type { AgentJournalSubmission } from '../../../../shared/agent-session-journal-types'
import { translate } from '@/i18n/i18n'
import { structuredAgentSessionRecordedRejectionParts } from '../../../../shared/structured-agent-session-rejection-words'
import { structuredAgentSessionRejectedShownInPlace } from '../../../../shared/structured-agent-session-message-projection'
import { agentSessionWriteNoticeText } from './agent-session-write-notice-text'
import type { NativeChatDeliveryNotice } from './NativeChatMessageRow'
import type { StructuredAgentSessionPendingSend } from './structured-agent-session-pending-sends'

/** Shared values, so a rebuilt map re-renders no row whose caption stayed the same. */
const STRUCTURED_AGENT_SESSION_DELIVERY_SENDING: NativeChatDeliveryNotice = { sending: true }
const STRUCTURED_AGENT_SESSION_DELIVERY_CONFIRMING: NativeChatDeliveryNotice = {
  sending: true,
  confirming: true
}
const STRUCTURED_AGENT_SESSION_DELIVERY_QUEUED: NativeChatDeliveryNotice = { queued: true }
const NO_COMMANDS: ReadonlySet<string> = new Set()
/** The doubt marker a host writes on a send its chat's close cut off before the agent took it. */
const STRUCTURED_AGENT_SESSION_CLOSED_BEFORE_ACKNOWLEDGEMENT =
  'provider_closed_before_acknowledgement'

export {
  agentSessionVisibleFailureFacts as structuredAgentSessionStartFailureFacts,
  agentSessionFailureStatedByRow as agentSessionFailureStatedByStartRow,
  sameAgentSessionFailureFact
} from '../../../../shared/agent-session-visible-failures'

/**
 * Keyed by the message id the transcript renders each message under; `agentName` is the chat's
 * agent, for the words. A message on its way says so quietly, and one the host rejected is worded
 * from the host's fact. A message whose delivery nobody can confirm says nothing on its row, as in
 * the common pattern: one this window could not confirm went back to its composer with the reason.
 * The exception is one the chat's close cut off before the agent took it: that send outlived its
 * window, so its row says so and offers it again.
 */
export function structuredAgentSessionDeliveryNotices(args: {
  pending: readonly StructuredAgentSessionPendingSend[]
  submissions: readonly AgentJournalSubmission[]
  agentName: string
  /** What the loaded start-failure rows state, from `structuredAgentSessionStartFailureFacts`. */
  startFailures: readonly AgentSessionFailureFact[]
  /** The loaded commands, from `structuredAgentSessionCommandItemIds`: they report their own. */
  commandItemIds?: ReadonlySet<string>
  /** Rows the host accepted and holds for after the agent's current step, read while it works. */
  heldItemIds?: ReadonlySet<string>
  /** Puts a message's text back in the composer; absent while the composer is not on screen. */
  resend?: (text: string) => void
}): ReadonlyMap<string, NativeChatDeliveryNotice> {
  const { agentName, submissions } = args
  const notices = new Map<string, NativeChatDeliveryNotice>()
  for (const id of args.heldItemIds ?? NO_COMMANDS) {
    notices.set(id, STRUCTURED_AGENT_SESSION_DELIVERY_QUEUED)
  }
  // A row under the id is the host's to describe, before the sender settles from it.
  const recorded = new Set(submissions.map((submission) => submission.clientMessageId))
  for (const entry of args.pending) {
    if (entry.phase === 'sending' && !recorded.has(entry.clientMessageId)) {
      notices.set(
        agentJournalSubmissionKey(entry.clientMessageId),
        entry.confirming
          ? STRUCTURED_AGENT_SESSION_DELIVERY_CONFIRMING
          : STRUCTURED_AGENT_SESSION_DELIVERY_SENDING
      )
    }
  }
  const shown = structuredAgentSessionRejectedShownInPlace(
    submissions,
    args.commandItemIds ?? NO_COMMANDS
  )
  for (const submission of submissions) {
    const id = agentJournalSubmissionKey(submission.clientMessageId)
    if (structuredAgentSessionSendCutByClose(submission)) {
      notices.set(id, {
        text: translate(
          'components.native-chat.closedBeforeTaken',
          'The chat closed before {{agent}} took this message, so it may not have been sent.',
          { agent: agentName }
        ),
        ...(args.resend ? { onResend: args.resend } : {})
      })
    } else if (submission.dispatchState === 'rejected' && shown.has(id)) {
      notices.set(id, {
        text: agentSessionWriteNoticeText(
          structuredAgentSessionRecordedRejectionParts(
            submission,
            { agentName },
            args.startFailures
          )
        )
      })
    }
  }
  return notices
}

/** A send the chat's close cut off before the agent acknowledged it: its delivery stays in doubt
 *  and no window still holds it, so nothing else offers it again. */
export function structuredAgentSessionSendCutByClose(submission: AgentJournalSubmission): boolean {
  return (
    submission.dispatchState === 'unknown' &&
    submission.recovered !== true &&
    submission.reason === STRUCTURED_AGENT_SESSION_CLOSED_BEFORE_ACKNOWLEDGEMENT
  )
}
