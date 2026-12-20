// @vitest-environment happy-dom

// A send this computer's queue for the server turned away never left it: it goes straight back to
// the composer, says the server was busy, and offers Send again. Checks of a send nobody confirmed
// skip the server's queued bulk reads.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  call: vi.fn(),
  compatible: vi.fn(async (): Promise<void> => undefined)
}))

vi.mock('@/runtime/structured-agent-session-client', () => ({
  callStructuredAgentSession: (...args: unknown[]) => mocks.call(...args),
  readStructuredAgentSessionItem: async () => null,
  supportsStructuredAgentSessionItemDetail: async () => true
}))
vi.mock('@/runtime/runtime-host-contact-regained', () => ({
  subscribeRuntimeHostContactRegained: () => () => {}
}))
vi.mock('@/runtime/runtime-rpc-client', () => ({
  ensureRuntimeEnvironmentCompatible: mocks.compatible
}))

import { RuntimeRpcCallError } from '@/runtime/runtime-rpc-result'
import {
  resetStructuredAgentSessionSendsForTests,
  sendStructuredAgentSessionMessage
} from './structured-agent-session-message-sender'
import {
  getStructuredAgentSessionSendNotice,
  structuredAgentSessionSendNoticeCanResend,
  structuredAgentSessionSendOut
} from './structured-agent-session-pending-sends'
import {
  forgetStructuredAgentSessionFence,
  noteStructuredAgentSessionFence
} from './structured-agent-session-send-attempt'
import {
  clearNativeChatComposerDraftsForTests,
  readNativeChatComposerDraft,
  structuredAgentSessionDraftScopeKey
} from './native-chat-composer-draft-store'
import { STRUCTURED_AGENT_SESSION_SEND_CONFIRM_WINDOW_MS } from './structured-agent-session-send-confirmation'

const SESSION = 'session-busy'
const target = { kind: 'environment', environmentId: 'server-a' } as const

function overloaded(method: string): RuntimeRpcCallError {
  return new RuntimeRpcCallError({
    id: method,
    ok: false,
    error: {
      code: 'runtime_rpc_queue_overloaded',
      message: 'Remote runtime call queue is full; retry after current calls finish.'
    },
    _meta: { runtimeId: 'runtime-1' }
  })
}

function send(text: string) {
  const sent = sendStructuredAgentSessionMessage({ sessionId: SESSION, target, text })
  if (!sent) {
    throw new Error(`refused: ${text}`)
  }
  return sent
}

function draftText(): string {
  return readNativeChatComposerDraft(structuredAgentSessionDraftScopeKey(SESSION)).text
}

function methodsCalled(): string[] {
  return mocks.call.mock.calls.map((call) => String(call[1]))
}

beforeEach(() => {
  vi.useFakeTimers()
  noteStructuredAgentSessionFence(SESSION, 1)
})

afterEach(() => {
  resetStructuredAgentSessionSendsForTests()
  forgetStructuredAgentSessionFence(SESSION)
  clearNativeChatComposerDraftsForTests()
  mocks.call.mockReset()
  vi.useRealTimers()
})

describe('a send the busy queue turned away', () => {
  it('comes straight back to the composer with the busy notice and Send again', async () => {
    mocks.call.mockRejectedValueOnce(overloaded('agentSession.send'))
    const sent = send('run the ablation again')

    // No 90 s of checks: the queue's refusal proves the request never left this computer.
    expect(await sent.outcome).toBe('returned')
    expect(methodsCalled()).toEqual(['agentSession.send'])
    expect(draftText()).toBe('run the ablation again')
    expect(getStructuredAgentSessionSendNotice(SESSION)).toBe(
      "The server is busy, so your message hasn't been sent yet."
    )
    expect(structuredAgentSessionSendNoticeCanResend(SESSION)).toBe(true)
    expect(structuredAgentSessionSendOut(SESSION)).toBe(false)
  })

  it('comes back the same way when the fence read before it was turned away', async () => {
    forgetStructuredAgentSessionFence(SESSION)
    mocks.call.mockRejectedValueOnce(overloaded('agentSession.history'))
    const sent = send('second message')

    expect(await sent.outcome).toBe('returned')
    expect(methodsCalled()).toEqual(['agentSession.history'])
    expect(mocks.call.mock.calls[0]?.[3]).toEqual({ lane: 'interactive' })
    expect(draftText()).toBe('second message')
    expect(structuredAgentSessionSendNoticeCanResend(SESSION)).toBe(true)
  })

  it('keeps every turned-away message in the composer, in order', async () => {
    for (const text of ['one', 'two', 'three']) {
      mocks.call.mockRejectedValueOnce(overloaded('agentSession.send'))
      expect(await send(text).outcome).toBe('returned')
    }
    expect(draftText()).toBe('one\n\ntwo\n\nthree')
  })

  it('clears Send again with the next send', async () => {
    mocks.call.mockRejectedValueOnce(overloaded('agentSession.send'))
    await send('first').outcome
    mocks.call.mockResolvedValueOnce({
      ok: true,
      replayed: false,
      fence: 1,
      cursor: { epoch: 'e', sequence: 1 },
      value: { clientMessageId: 'x', submission: { dispatchState: 'accepted', submittedAt: 1 } }
    })
    await send('first').outcome
    expect(getStructuredAgentSessionSendNotice(SESSION)).toBeNull()
    expect(structuredAgentSessionSendNoticeCanResend(SESSION)).toBe(false)
  })
})

describe('a send nobody confirmed', () => {
  it('asks the host in the interactive lane and does not offer Send again', async () => {
    mocks.call.mockImplementation(async (_target: unknown, method: unknown) => {
      if (method === 'agentSession.send') {
        throw new Error('connection closed')
      }
      return {
        ok: true,
        page: { items: [], submissions: [], queuedMessages: [], hasOlder: false, window: {} }
      }
    })
    const sent = send('maybe landed')
    await vi.advanceTimersByTimeAsync(STRUCTURED_AGENT_SESSION_SEND_CONFIRM_WINDOW_MS)

    expect(await sent.outcome).toBe('unconfirmed')
    const checks = mocks.call.mock.calls.filter((call) => call[1] === 'agentSession.history')
    expect(checks.length).toBeGreaterThan(0)
    for (const check of checks) {
      expect(check[3]).toEqual({ lane: 'interactive' })
    }
    // It may have reached the agent: the text is back, but resending is the person's call.
    expect(draftText()).toBe('maybe landed')
    expect(structuredAgentSessionSendNoticeCanResend(SESSION)).toBe(false)
  })
})
