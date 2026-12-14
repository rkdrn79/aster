import { describe, expect, it } from 'vitest'
import {
  isAgentSessionModelRouting,
  type AgentSessionModelRouting
} from '../../shared/agent-session-model-routing'
import {
  isPersistedAgentSessionRecord,
  type AgentSessionRecord
} from '../../shared/agent-session-record'
import { agentSessionRecordFixture } from '../native-chat/agent-session-record-test-fixture'
import {
  advanceAgentSessionModelRouting,
  setAgentSessionRecordModelRouting,
  writeAgentSessionModelRouting
} from './agent-session-record-model-routing'

const ROUTING: AgentSessionModelRouting = {
  category: 'review-cross',
  provider: 'codex',
  chain: [{ model: 'gpt-5.6-sol', effort: 'high' }, { model: 'gpt-5.6-terra' }],
  index: 0
}

/** The one write a record store offers for notes, over an in-memory record. */
function storeOf(initial: AgentSessionRecord) {
  let record = initial
  return {
    read: () => record,
    store: {
      mutateNote: (_id: string, apply: (current: AgentSessionRecord) => AgentSessionRecord) => {
        record = apply(record)
        return Promise.resolve(record)
      }
    }
  }
}

describe('a routed worker record', () => {
  it('keeps its chain on the record and survives the record validator', async () => {
    const held = storeOf(agentSessionRecordFixture({ sessionId: 'session-routed-1' }))
    await writeAgentSessionModelRouting(held.store, 'session-routed-1', ROUTING)
    expect(held.read().routing).toEqual(ROUTING)
    expect(isPersistedAgentSessionRecord(JSON.parse(JSON.stringify(held.read())))).toBe(true)
    await writeAgentSessionModelRouting(held.store, 'session-routed-1', null)
    expect(held.read()).not.toHaveProperty('routing')
  })

  it('refuses a chain it cannot validate rather than writing it', () => {
    const record = agentSessionRecordFixture({ sessionId: 'session-routed-2' })
    const unwritable: AgentSessionModelRouting[] = [
      { ...ROUTING, category: 'dreaming' },
      { ...ROUTING, chain: [] },
      { ...ROUTING, index: 2 },
      { ...ROUTING, chain: Array.from({ length: 9 }, (_, i) => ({ model: `m-${String(i)}` })) }
    ]
    for (const bad of unwritable) {
      expect(isAgentSessionModelRouting(bad)).toBe(false)
      expect(() => setAgentSessionRecordModelRouting(record, bad, 1)).toThrow()
    }
    // A provider that is not an agent chat: the validator refuses it, so a stored record never holds one.
    expect(isAgentSessionModelRouting({ ...ROUTING, provider: 'gemini' })).toBe(false)
    expect(isPersistedAgentSessionRecord({ ...record, routing: { ...ROUTING, index: 9 } })).toBe(
      false
    )
  })

  it('moves the chain once for one failure: the second writer finds it already moved', async () => {
    const held = storeOf(
      agentSessionRecordFixture({ sessionId: 'session-routed-3', routing: ROUTING })
    )
    const next = { ...ROUTING, index: 1, handledTurnId: 'turn-1' }
    expect(await advanceAgentSessionModelRouting(held.store, 'session-routed-3', 0, next)).toBe(
      true
    )
    expect(await advanceAgentSessionModelRouting(held.store, 'session-routed-3', 0, next)).toBe(
      false
    )
    expect(held.read().routing).toEqual(next)
  })
})
