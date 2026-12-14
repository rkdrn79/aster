// What a failed request says, read back from the chat's journal. The turn-completion edge carries no
// error text, so the fallback reads the rows the adapter wrote for that request: the provider's
// sentence on the failed turn's error rows, or the rejection a refused send carries.

import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../shared/agent-session-journal-types'
import { isRootAgentJournalItem } from '../../shared/agent-session-journal-producer'
import { readAgentSessionFailureFact } from '../../shared/agent-session-failure'
import { isRecord } from '../../shared/agent-status-child-work-value-guards'
import { readAgentJournalTurn } from '../../shared/agent-session-turn-record'

export type FailedRequest = {
  /** The request's id: the turn's id, or the user message item's key for a send the provider refused. */
  requestId: string
  /** Everything the provider said about the failure. */
  text: string
  claudeError?: string
  codexErrorInfo?: string
  /** A typed reset time (epoch ms) from a usage-limit fact. */
  resetAtMs?: number
  /** The message that opened the request, to send again; null when it cannot be read as text. */
  userText: string | null
  /** The request ran a tool or changed a file: sending it whole again could repeat that work. */
  didWork: boolean
}

function messageText(item: AgentJournalRenderItem | undefined): string | null {
  if (item?.body.kind !== 'message' || item.body.role !== 'user') {
    return null
  }
  const text = item.body.blocks
    .map((block) => (block.type === 'text' ? block.text : ''))
    .filter(Boolean)
    .join('\n')
    .trim()
  return text || null
}

/** The message that opened a turn: the one its record names, else the latest message from the person before it. */
function openingMessageText(
  items: readonly AgentJournalRenderItem[],
  turnItem: AgentJournalRenderItem,
  userItemId: string | undefined
): string | null {
  const named = userItemId ? messageText(items.find((item) => item.itemId === userItemId)) : null
  if (named) {
    return named
  }
  const at = items.indexOf(turnItem)
  for (let index = at - 1; index >= 0; index -= 1) {
    const text = isRootAgentJournalItem(items[index]) ? messageText(items[index]) : null
    if (text) {
      return text
    }
  }
  return null
}

/** The `type`, `code` and `codexErrorInfo` a bounded provider frame states, read from its JSON head. */
function frameFields(head: string): { claudeError?: string; codexErrorInfo?: string } {
  try {
    const record: unknown = JSON.parse(head)
    if (!isRecord(record)) {
      return {}
    }
    const params = isRecord(record.params) ? record.params : record
    const info = isRecord(params.error) ? params.error.codexErrorInfo : undefined
    const claudeError = typeof record.error === 'string' ? record.error : undefined
    return {
      ...(claudeError ? { claudeError } : {}),
      ...(typeof info === 'string' ? { codexErrorInfo: info } : {})
    }
  } catch {
    return {}
  }
}

function addErrorRow(
  into: Pick<FailedRequest, 'claudeError' | 'codexErrorInfo' | 'resetAtMs'>,
  parts: string[],
  item: AgentJournalRenderItem
): void {
  const body = item.body
  if (body.kind !== 'status' || body.tone !== 'error') {
    return
  }
  if (body.text) {
    parts.push(body.text)
  }
  if (body.failure) {
    const fact = readAgentSessionFailureFact(body.failure)
    if (fact?.detail?.text) {
      parts.push(fact.detail.text)
    }
    if (fact?.usageLimit?.resetsAt) {
      into.resetAtMs = fact.usageLimit.resetsAt
    }
  }
  if (body.providerFrame?.payload.head) {
    const fields = frameFields(body.providerFrame.payload.head)
    into.claudeError ??= fields.claudeError
    into.codexErrorInfo ??= fields.codexErrorInfo
    parts.push(body.providerFrame.payload.head)
  }
}

/**
 * The failed request `requestId`, or null when the journal holds no failure for it (the rows are not
 * written yet, or the request did not fail). A turn is found by its provider turn id; a refused send
 * by the key of its user message, which is how the completion edge names it.
 */
export function readFailedRequest(
  items: readonly AgentJournalRenderItem[],
  submissions: readonly AgentJournalSubmission[],
  requestId: string
): FailedRequest | null {
  const turnItem = items.find((item) => readAgentJournalTurn(item.body)?.turnId === requestId)
  const into: Pick<FailedRequest, 'claudeError' | 'codexErrorInfo' | 'resetAtMs'> = {}
  const parts: string[] = []
  if (turnItem) {
    const turn = readAgentJournalTurn(turnItem.body)
    if (turn?.outcome !== 'failure') {
      return null
    }
    let didWork = false
    for (const item of items) {
      if (
        item.turnScope?.kind !== 'turn' ||
        item.turnScope.turnItemId !== turnItem.itemId ||
        !isRootAgentJournalItem(item)
      ) {
        continue
      }
      if (item.body.kind === 'tool-call' || item.body.kind === 'diff') {
        didWork = true
      }
      addErrorRow(into, parts, item)
    }
    if (parts.length === 0) {
      return null
    }
    return {
      requestId,
      text: parts.join('\n'),
      ...into,
      userText: openingMessageText(items, turnItem, turn.userItemId),
      didWork
    }
  }
  const submission = submissions.find(
    (entry) =>
      entry.dispatchState === 'rejected' &&
      entry.clientMessageId &&
      requestId.includes(entry.clientMessageId)
  )
  if (!submission) {
    return null
  }
  const fact = readAgentSessionFailureFact(submission.rejection)
  if (fact?.detail?.text) {
    parts.push(fact.detail.text)
  }
  if (submission.reason) {
    parts.push(submission.reason)
  }
  if (parts.length === 0) {
    return null
  }
  return {
    requestId,
    text: parts.join('\n'),
    ...(fact?.usageLimit?.resetsAt ? { resetAtMs: fact.usageLimit.resetsAt } : {}),
    userText: messageText(items.find((item) => item.itemId === requestId)),
    didWork: false
  }
}
