// What a handoff carries into the fresh session: the state brief, the chat's recent requests, and
// the person's last request verbatim when nothing answered it yet.

import { isAsterAuthoredMessageText, withAsterContext } from '../../shared/aster-context-block'
import { agentSessionCurrentContextRows } from '../../shared/agent-session-context-clear'
import type { AgentJournalRenderItem } from '../../shared/agent-session-journal-types'

const RECENT_REQUESTS = 5
const RECENT_REQUEST_CHARS = 300
export const HANDOFF_BRIEF_LABEL = 'Handoff brief'

export const HANDOFF_CONTINUE_REQUEST =
  '[Aster] This chat moved to a fresh session to free context. Nothing is pending from the person. Read the brief below, reply in one or two lines with where the work stands and what comes next, then wait for the next message.'

function messageText(item: AgentJournalRenderItem): string {
  return item.body.kind === 'message'
    ? item.body.blocks
        .map((block) => (block.type === 'text' ? block.text : ''))
        .join('')
        .trim()
    : ''
}

/** A message the person typed: not a command, not another agent's, not one of Aster's own. */
export function isPersonRequest(item: AgentJournalRenderItem): boolean {
  return (
    item.body.kind === 'message' &&
    item.body.role === 'user' &&
    item.body.command === undefined &&
    item.body.from === undefined &&
    !isAsterAuthoredMessageText(messageText(item))
  )
}

function isRequest(item: AgentJournalRenderItem): boolean {
  return (
    item.body.kind === 'message' &&
    item.body.role === 'user' &&
    item.body.command === undefined &&
    messageText(item) !== ''
  )
}

export type HandoffRequests = {
  /** The latest request in the current context, and whether a reply followed it. */
  last: { text: string; answered: boolean; fromPerson: boolean } | null
  /** The person's latest requests, oldest first, clipped. */
  recent: string[]
}

export function readHandoffRequests(items: readonly AgentJournalRenderItem[]): HandoffRequests {
  const current = agentSessionCurrentContextRows([...items]).items
  const lastRequest = current.findLast(isRequest)
  const answered =
    lastRequest !== undefined &&
    current.some(
      (item) =>
        item.sequence > lastRequest.sequence &&
        item.body.kind === 'message' &&
        item.body.role === 'assistant' &&
        messageText(item) !== ''
    )
  const recent = items
    .filter(isPersonRequest)
    .slice(-RECENT_REQUESTS)
    .map((item) => {
      const text = messageText(item).replace(/\s+/gu, ' ')
      return text.length > RECENT_REQUEST_CHARS
        ? `${text.slice(0, RECENT_REQUEST_CHARS - 1)}…`
        : text
    })
  return {
    last: lastRequest
      ? { text: messageText(lastRequest), answered, fromPerson: isPersonRequest(lastRequest) }
      : null,
    recent
  }
}

/** The seed message: the unanswered request verbatim (or Aster's continue line) with the brief. */
export function composeHandoffSeed(input: {
  brief: string | null
  requests: HandoffRequests
  /** A request the caller hands over, which wins over the chat's own. */
  request?: string
}): string {
  const pending =
    input.request ??
    (input.requests.last && !input.requests.last.answered ? input.requests.last.text : null)
  const body = [
    'This chat continues from an earlier session of the same conversation, which grew too long. The person still sees the whole conversation; you start from this brief. Check a fact with the commands it names before relying on it.',
    '',
    input.brief ?? 'No research state brief is available for this workspace.'
  ]
  if (input.requests.recent.length) {
    body.push(
      '',
      '## Recent requests in this chat',
      ...input.requests.recent.map((text) => `- ${text}`)
    )
  }
  return withAsterContext(pending ?? HANDOFF_CONTINUE_REQUEST, {
    label: HANDOFF_BRIEF_LABEL,
    body: body.join('\n')
  })
}
