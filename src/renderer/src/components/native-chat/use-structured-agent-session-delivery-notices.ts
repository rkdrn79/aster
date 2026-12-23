import { useCallback, useEffect, useMemo, useRef } from 'react'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../../shared/agent-session-journal-types'
import { dispatchWasWithdrawn } from '../../../../shared/structured-agent-session-dispatch-rejection'
import { structuredAgentSessionCommandItemIds } from '../../../../shared/structured-agent-session-message-projection'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session-journal-item-key'
import { isQueuedAgentJournalSubmission } from '../../../../shared/agent-session-queued-submission'
import {
  structuredAgentSessionDeliveryNotices,
  structuredAgentSessionSendCutByClose
} from './structured-agent-session-delivery-notices'
import type { StructuredAgentSessionPendingSend } from './structured-agent-session-pending-sends'
import { useStructuredAgentSessionStartFailureFacts } from './use-structured-agent-session-start-failure-facts'
import type { NativeChatDeliveryNotice } from './NativeChatMessageRow'
import type { NativeChatComposerHandle } from './native-chat-composer-types'
import type { AgentSessionFailureFact } from '../../../../shared/agent-session-failure'

const NO_SUBMISSIONS: readonly AgentJournalSubmission[] = []

/** The structured chat's delivery notices, by the message id each row renders under. */
export function useStructuredAgentSessionDeliveryNotices(args: {
  pending: readonly StructuredAgentSessionPendingSend[]
  submissions: readonly AgentJournalSubmission[]
  journalItems: readonly AgentJournalRenderItem[]
  agentName: string
  startFailures?: readonly AgentSessionFailureFact[]
  /** The agent is working, so a message the host holds waits for its current step. */
  isWorking?: boolean
  /** Puts a message's text back in the composer, for a send a close cut off. */
  resend?: (text: string) => void
}): ReadonlyMap<string, NativeChatDeliveryNotice> {
  const { agentName, pending, submissions } = args
  const heldItemIds = useHeldItemIds(submissions, args.isWorking === true)
  // Only a chat with a message shown as not sent reads the journal's rows and loaded items, so in a
  // chat with none a streaming turn rebuilds no notice.
  const hasRejected = submissions.some(
    (submission) => submission.dispatchState === 'rejected' && !dispatchWasWithdrawn(submission)
  )
  const hasCutByClose = submissions.some(structuredAgentSessionSendCutByClose)
  const journalRows = hasRejected || hasCutByClose ? submissions : NO_SUBMISSIONS
  const loadedFailures = useStructuredAgentSessionStartFailureFacts(
    args.journalItems,
    hasRejected && args.startFailures === undefined
  )
  const startFailures = args.startFailures ?? loadedFailures
  const commandItemIds = useCommandItemIds(args.journalItems, hasRejected)
  const notices = useMemo(
    () =>
      structuredAgentSessionDeliveryNotices({
        pending,
        submissions: journalRows,
        agentName,
        startFailures,
        commandItemIds,
        heldItemIds,
        ...(args.resend ? { resend: args.resend } : {})
      }),
    [pending, journalRows, agentName, startFailures, commandItemIds, heldItemIds, args.resend]
  )
  // A submission batch rebuilds the map; one that says the same keeps the old, so no row re-renders.
  const previousRef = useRef(notices)
  const stable = sameNoticesKept(previousRef.current, notices)
  useEffect(() => {
    previousRef.current = stable
  }, [stable])
  return stable
}

const NO_COMMANDS: ReadonlySet<string> = new Set()

/** The rows the host accepted and has not handed to the agent, while it works; keyed by a string
 *  so a streaming turn's batches rebuild nothing. */
function useHeldItemIds(
  submissions: readonly AgentJournalSubmission[],
  working: boolean
): ReadonlySet<string> {
  const key = working
    ? submissions
        .filter(isQueuedAgentJournalSubmission)
        .map((submission) => agentJournalSubmissionKey(submission.clientMessageId))
        .join('\n')
    : ''
  return useMemo(() => (key ? new Set(key.split('\n')) : NO_COMMANDS), [key])
}

/** The loaded commands, read only while `enabled`, and held while unchanged so a streaming turn
 *  rebuilds no notice. */
function useCommandItemIds(
  items: readonly AgentJournalRenderItem[],
  enabled: boolean
): ReadonlySet<string> {
  const ids = useMemo(
    () => (enabled ? structuredAgentSessionCommandItemIds(items) : NO_COMMANDS),
    [enabled, items]
  )
  const previousRef = useRef(ids)
  const previous = previousRef.current
  const stable =
    previous.size === ids.size && [...ids].every((id) => previous.has(id)) ? previous : ids
  useEffect(() => {
    previousRef.current = stable
  }, [stable])
  return stable
}

/** `next`, reusing each notice `previous` words the same way, and `previous` itself when all are. */
function sameNoticesKept(
  previous: ReadonlyMap<string, NativeChatDeliveryNotice>,
  next: ReadonlyMap<string, NativeChatDeliveryNotice>
): ReadonlyMap<string, NativeChatDeliveryNotice> {
  if (previous === next) {
    return next
  }
  let allKept = previous.size === next.size
  const kept = new Map<string, NativeChatDeliveryNotice>()
  for (const [id, notice] of next) {
    const before = previous.get(id)
    const same =
      before !== undefined &&
      before.text === notice.text &&
      before.sending === notice.sending &&
      before.confirming === notice.confirming &&
      before.queued === notice.queued &&
      (before.onDismiss === undefined) === (notice.onDismiss === undefined)
    allKept &&= same
    kept.set(id, same ? before : notice)
  }
  return allKept ? previous : kept
}

/** A structured chat's start failures, read where a message shows as not sent or for Claude's
 *  sign-in, and the notices under its unsent messages. */
export function useStructuredAgentSessionDeliveryFacts(args: {
  pending: readonly StructuredAgentSessionPendingSend[]
  submissions: readonly AgentJournalSubmission[]
  journalItems: readonly AgentJournalRenderItem[]
  agent: string
  agentName: string
  /** A queued message came back to its card. */
  hasReturnedCard: boolean
  isWorking?: boolean
  /** The chat's composer, where a send a close cut off goes back to be sent again. */
  composer?: { readonly current: NativeChatComposerHandle | null }
}): {
  startFailures: readonly AgentSessionFailureFact[]
  deliveryNotices: ReadonlyMap<string, NativeChatDeliveryNotice>
} {
  const needsFailureFacts =
    args.hasReturnedCard ||
    args.submissions.some(
      (submission) => submission.dispatchState === 'rejected' && !dispatchWasWithdrawn(submission)
    )
  const startFailures = useStructuredAgentSessionStartFailureFacts(
    args.journalItems,
    needsFailureFacts || args.agent === 'claude'
  )
  const composer = args.composer
  const resend = useCallback(
    (text: string) => {
      composer?.current?.appendText(text)
      composer?.current?.focus()
    },
    [composer]
  )
  const deliveryNotices = useStructuredAgentSessionDeliveryNotices({
    pending: args.pending,
    submissions: args.submissions,
    journalItems: args.journalItems,
    startFailures,
    agentName: args.agentName,
    isWorking: args.isWorking === true,
    ...(composer ? { resend } : {})
  })
  return { startFailures, deliveryNotices }
}
