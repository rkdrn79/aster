import { describe, expect, it } from 'vitest'
import { researchChatCardRows } from './research-chat-card-rows'
import type { ResearchChatCard, ResearchChatCardReceipt } from './research-chat-card-types'
import { AT, testClaim, testExperiment, testProposal } from './research-chat-card.test-support'

function claimCard(id: string, at: number): ResearchChatCard {
  return { id, kind: 'claim', at, data: { claim: testClaim({ id }) } }
}

function proposalCard(id: string, at: number): ResearchChatCard {
  return {
    id,
    kind: 'proposal',
    at,
    data: { proposal: testProposal({ id }), experiment: testExperiment() }
  }
}

function receipt(id: string, at: number, text = 'Done'): ResearchChatCardReceipt {
  return { id, kind: 'claim', at, decidedAt: at + 1000, text }
}

describe('researchChatCardRows', () => {
  it('orders cards by the time they are anchored at, then by id', () => {
    const rows = researchChatCardRows({
      cards: [claimCard('c', AT + 5), proposalCard('b', AT), claimCard('a', AT)],
      receipts: {}
    })
    expect(rows.map((row) => row.id)).toEqual(['a', 'b', 'c'])
    expect(rows.every((row) => row.kind === 'card')).toBe(true)
  })

  it('shows a decided card as its receipt, in the place the card stood', () => {
    const rows = researchChatCardRows({
      cards: [claimCard('later', AT + 10), claimCard('decided', AT)],
      receipts: { decided: receipt('decided', AT, 'Wrote 84.1% into the paper') }
    })
    expect(rows.map((row) => [row.id, row.kind])).toEqual([
      ['decided', 'receipt'],
      ['later', 'card']
    ])
    const [first] = rows
    expect(first?.kind === 'receipt' ? first.receipt.text : null).toBe('Wrote 84.1% into the paper')
  })

  it('keeps a receipt after its record is gone, so the decision stays in the transcript', () => {
    const rows = researchChatCardRows({
      cards: [],
      receipts: { gone: receipt('gone', AT), other: receipt('other', AT + 1) }
    })
    expect(rows.map((row) => row.id)).toEqual(['gone', 'other'])
  })

  it('draws a card once however many sources report it', () => {
    const rows = researchChatCardRows({
      cards: [claimCard('same', AT), claimCard('same', AT + 50)],
      receipts: {}
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]?.at).toBe(AT)
  })

  it('has no rows when nothing waits and nothing was decided', () => {
    expect(researchChatCardRows({ cards: [], receipts: {} })).toEqual([])
  })
})
