import { describe, expect, it } from 'vitest'
import {
  researchHubClosedChats,
  researchHubEffectiveStrip,
  researchHubStripChats,
  researchHubStripTerminals,
  researchHubTerminalEntry,
  researchHubTerminalTabId,
  type ResearchHubStripInput
} from './research-hub-open-chats'

const chat = (entityId: string, createdAt: number) => ({ entityId, createdAt })

function input(over: Partial<ResearchHubStripInput>): ResearchHubStripInput {
  return {
    stored: undefined,
    seed: undefined,
    hubChats: [],
    existing: new Set(),
    terminals: new Set(),
    reconciled: true,
    closing: new Set(),
    ...over
  }
}

describe('one set of open chats', () => {
  it('keeps the strip order for chats and terminals that are still there', () => {
    const strip = researchHubEffectiveStrip(
      input({
        stored: ['b', 'terminal:t1', 'gone', 'a', 'terminal:t-closed'],
        hubChats: [chat('a', 1), chat('b', 2)],
        existing: new Set(['a', 'b']),
        terminals: new Set(['t1'])
      })
    )
    expect(strip).toEqual({ strip: ['b', 'terminal:t1', 'a'], pending: [] })
  })

  it('after a restart, brings back the terminals still alive in order and drops the rest quietly', () => {
    const strip = researchHubEffectiveStrip(
      input({
        stored: ['terminal:t1', 'a', 'terminal:dead', 'terminal:t2'],
        hubChats: [chat('a', 1)],
        existing: new Set(['a']),
        terminals: new Set(['t2', 't1'])
      })
    )
    expect(strip.strip).toEqual(['terminal:t1', 'a', 'terminal:t2'])
  })

  it('never makes a tab of a chat the person did not open (a phone, a page, an agent)', () => {
    const strip = researchHubEffectiveStrip(
      input({
        stored: ['a'],
        hubChats: [chat('a', 1), chat('phone', 30), chat('agent-made', 20)],
        existing: new Set(['a', 'phone', 'agent-made', 'writing-page'])
      })
    )
    expect(strip).toEqual({ strip: ['a'], pending: [] })
  })

  it('keeps a subtask the person opened, which the sidebar does not list', () => {
    const strip = researchHubEffectiveStrip(
      input({ stored: ['a', 'sub'], hubChats: [chat('a', 1)], existing: new Set(['a', 'sub']) })
    )
    expect(strip.strip).toEqual(['a', 'sub'])
  })

  it('before a 1.4.1 project is settled, counts the hub chats its strip left out as closed', () => {
    const strip = researchHubEffectiveStrip(
      input({
        stored: undefined,
        seed: 'shown',
        hubChats: [chat('old', 1), chat('shown', 5), chat('newer', 9), chat('closing', 12)],
        existing: new Set(['old', 'shown', 'newer', 'closing', 'writing-page']),
        closing: new Set(['closing']),
        reconciled: false
      })
    )
    // A page's chat is not the person's tab to settle; it stays open and listed.
    expect(strip).toEqual({ strip: ['shown'], pending: ['newer', 'old'] })
  })

  it('tells terminals from chats in the strip', () => {
    const entry = researchHubTerminalEntry('t1')
    expect(entry).toBe('terminal:t1')
    expect(researchHubTerminalTabId(entry)).toBe('t1')
    expect(researchHubTerminalTabId('session-1')).toBeNull()
    expect(researchHubTerminalTabId('terminal:')).toBeNull()
    expect(researchHubStripChats(['a', entry, 'b'])).toEqual(['a', 'b'])
    expect(researchHubStripTerminals(['a', entry, 'b'])).toEqual(['t1'])
  })
})

describe('the Closed list', () => {
  const describe_ = (id: string) =>
    id === 'legacy' ? { name: 'Legacy plan', agent: 'claude' } : null

  it('lists the newest closed chat first, by the name it had, and not ones open again', () => {
    const closed = researchHubClosedChats(
      [
        { sessionId: 'first', index: 0, name: 'Seed sweep', agent: 'codex' },
        { sessionId: 'reopened', index: 1, name: 'Ablation plan' },
        { sessionId: 'subtask', index: 2, hidden: true },
        { sessionId: 'second', index: 0, name: 'Method draft', agent: 'claude' }
      ],
      new Set(['reopened', 'subtask']),
      [],
      describe_
    )
    expect(closed).toEqual([
      { sessionId: 'second', name: 'Method draft', agent: 'claude' },
      { sessionId: 'first', name: 'Seed sweep', agent: 'codex' }
    ])
  })

  it('adds the 1.4.1 chats still waiting to be settled, named as their tab names them now', () => {
    const closed = researchHubClosedChats(
      [{ sessionId: 'unnamed', index: 0 }],
      new Set(['legacy', 'unnamed']),
      ['legacy', 'unnamed'],
      describe_
    )
    expect(closed).toEqual([
      { sessionId: 'unnamed', name: null, agent: null },
      { sessionId: 'legacy', name: 'Legacy plan', agent: 'claude' }
    ])
  })
})
