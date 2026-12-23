import { describe, expect, it, vi } from 'vitest'
import type { AgentJournalSubmission } from '../../../../shared/agent-session-journal-types'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session-journal-item-key'
import {
  structuredAgentSessionDeliveryNotices,
  structuredAgentSessionSendCutByClose
} from './structured-agent-session-delivery-notices'

// A message sent a moment before its chat closed: the host handed it to the agent, then the close
// stopped the agent before it took the message, so its delivery stays in doubt. No window holds it
// any more (the one that sent it reloaded or closed the chat), so its own row says so and offers it
// again.

function row(patch: Partial<AgentJournalSubmission> = {}): AgentJournalSubmission {
  return {
    clientMessageId: 'second-message',
    fence: 1,
    payloadFingerprint: 'fp',
    dispatchState: 'unknown',
    providerItemId: null,
    reason: 'provider_closed_before_acknowledgement',
    submittedAt: 1,
    resolvedAt: 2,
    ...patch
  }
}

function noticeFor(submission: AgentJournalSubmission, resend?: (text: string) => void) {
  return structuredAgentSessionDeliveryNotices({
    pending: [],
    submissions: [submission],
    agentName: 'Claude',
    startFailures: [],
    ...(resend ? { resend } : {})
  }).get(agentJournalSubmissionKey(submission.clientMessageId))
}

describe('a send its chat closed on', () => {
  it('says the agent may not have it, and offers it again', () => {
    const resend = vi.fn()
    const notice = noticeFor(row(), resend)
    expect(notice?.text).toBe(
      'The chat closed before Claude took this message, so it may not have been sent.'
    )
    notice?.onResend?.('the second message')
    expect(resend).toHaveBeenCalledWith('the second message')
  })

  it('still says so while there is no composer to send it from', () => {
    const notice = noticeFor(row())
    expect(notice?.text).toContain('may not have been sent')
    expect(notice?.onResend).toBeUndefined()
  })

  it.each([
    ['a send still outstanding', row({ reason: null })],
    ['one recovered after a host restart', row({ recovered: true })],
    ['one the agent took', row({ dispatchState: 'accepted', reason: null })],
    [
      'one an agent that died left in doubt',
      row({ reason: 'provider_exited_before_acknowledgement' })
    ]
  ])('says nothing on %s', (_name, submission) => {
    expect(structuredAgentSessionSendCutByClose(submission)).toBe(false)
    expect(noticeFor(submission, vi.fn())).toBeUndefined()
  })
})
