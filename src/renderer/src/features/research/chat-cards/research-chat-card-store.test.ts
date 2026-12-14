// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  parseResearchChatCardMemory,
  researchChatFirstSeen,
  researchChatReceipts,
  trimResearchChatCardMemory,
  useResearchChatCardStore
} from './research-chat-card-store'

const STORAGE_KEY = 'aster.research-chat-cards.v1'

beforeEach(() => {
  localStorage.clear()
  useResearchChatCardStore.setState({ chats: {}, refreshTick: 0 })
})
afterEach(() => localStorage.clear())

describe('research chat card memory', () => {
  it('keeps a receipt per chat and writes it to storage', () => {
    const { recordReceipt } = useResearchChatCardStore.getState()
    recordReceipt('chat-1', { id: 'a', kind: 'claim', at: 5, decidedAt: 9, text: 'Done' })
    recordReceipt('chat-2', { id: 'b', kind: 'watch', at: 6, decidedAt: 10, text: 'Dismissed' })
    const { chats } = useResearchChatCardStore.getState()
    expect(Object.keys(researchChatReceipts(chats, 'chat-1'))).toEqual(['a'])
    expect(Object.keys(researchChatReceipts(chats, 'chat-2'))).toEqual(['b'])
    expect(researchChatReceipts(chats, 'missing')).toEqual({})
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(saved['chat-1'].receipts.a.text).toBe('Done')
  })

  it('stamps an id with the first time it was seen and never moves it', () => {
    const { noteSeen } = useResearchChatCardStore.getState()
    noteSeen('chat-1', ['x', 'y'], 100)
    noteSeen('chat-1', ['y', 'z'], 200)
    expect(researchChatFirstSeen(useResearchChatCardStore.getState().chats, 'chat-1')).toEqual({
      x: 100,
      y: 100,
      z: 200
    })
  })

  it('reads what an earlier session saved, and drops a damaged chat', () => {
    const memory = parseResearchChatCardMemory(
      JSON.stringify({
        'chat-1': {
          receipts: { a: { id: 'a', kind: 'figure', at: 1, decidedAt: 2, text: 'Kept' } },
          firstSeen: { a: 1 },
          touchedAt: 3
        },
        'chat-2': { receipts: { b: { id: 'b', kind: 'not-a-kind', at: 1 } } }
      })
    )
    expect(memory['chat-1']?.receipts['a']?.text).toBe('Kept')
    expect(memory['chat-2']).toEqual({ receipts: {}, firstSeen: {}, touchedAt: 0 })
    expect(parseResearchChatCardMemory('not json')).toEqual({})
    expect(parseResearchChatCardMemory(null)).toEqual({})
    expect(parseResearchChatCardMemory('[1,2]')).toEqual({})
  })

  it('drops the oldest entries so the store stays small', () => {
    const receipts = Object.fromEntries(
      Array.from({ length: 150 }, (_, index) => [
        `r${index}`,
        { id: `r${index}`, kind: 'claim' as const, at: index, decidedAt: index, text: 'x' }
      ])
    )
    const chats = Object.fromEntries(
      Array.from({ length: 45 }, (_, index) => [
        `chat-${index}`,
        { receipts: index === 44 ? receipts : {}, firstSeen: {}, touchedAt: index }
      ])
    )
    const trimmed = trimResearchChatCardMemory(chats)
    expect(Object.keys(trimmed)).toHaveLength(40)
    expect(trimmed['chat-0']).toBeUndefined()
    expect(Object.keys(trimmed['chat-44']?.receipts ?? {})).toHaveLength(120)
    expect(trimmed['chat-44']?.receipts['r149']).toBeDefined()
    expect(trimmed['chat-44']?.receipts['r0']).toBeUndefined()
  })

  it('forgets a chat', () => {
    const state = useResearchChatCardStore.getState()
    state.noteSeen('chat-1', ['x'], 1)
    state.forgetChat('chat-1')
    expect(useResearchChatCardStore.getState().chats['chat-1']).toBeUndefined()
  })
})
