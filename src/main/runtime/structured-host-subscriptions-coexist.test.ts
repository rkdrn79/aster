import { describe, expect, it, vi } from 'vitest'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import type { StructuredAttentionMobileDelivery } from './structured-agent-session-mobile-attention'
import { installStructuredChatHandoff } from './structured-agent-session-handoff-install'
import { installStructuredHostTurnSubscriptions } from './structured-host-turn-subscriptions'

// Two policies listen for a settled turn on every structured host: O3's model fallback (installed
// with the host's turn subscriptions) and E's chat handoff (installed from the runtime's worktree
// listing). Both must subscribe, once each, under their own ids.
function fakeHost() {
  const subscribed: string[] = []
  const host = {
    deps: { store: { getRecord: () => null }, logger: { warn: vi.fn() } },
    subscribeTurnCompletions: vi.fn((subscriber: { id: string }) => {
      subscribed.push(subscriber.id)
      return () => {}
    })
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a stub of the two members the installs touch; a new one fails the test.
  return { host: host as unknown as StructuredAgentSessionHost, subscribed }
}

function attentionDeliveryStub(): StructuredAttentionMobileDelivery {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the host only calls deliver and reconcile; a new call fails the test.
  return { deliver: vi.fn(), reconcile: vi.fn() } as unknown as StructuredAttentionMobileDelivery
}

describe('structured host turn policies', () => {
  it('subscribes the model fallback and the chat handoff once each, and attention delivery when wired', () => {
    const { host, subscribed } = fakeHost()
    installStructuredHostTurnSubscriptions(host, undefined)
    installStructuredChatHandoff(host, { readSettings: () => undefined })
    // A second install of the handoff on the same host does nothing.
    installStructuredChatHandoff(host, { readSettings: () => undefined })
    expect([...subscribed].sort()).toEqual(['host-chat-handoff', 'model-fallback'])

    const withAttention = fakeHost()
    installStructuredHostTurnSubscriptions(withAttention.host, attentionDeliveryStub())
    installStructuredChatHandoff(withAttention.host, { readSettings: () => undefined })
    expect([...withAttention.subscribed].sort()).toEqual([
      'host-attention-delivery',
      'host-chat-handoff',
      'model-fallback'
    ])
  })
})
