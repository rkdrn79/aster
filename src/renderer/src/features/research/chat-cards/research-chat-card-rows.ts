import type {
  ResearchChatCard,
  ResearchChatCardReceipt,
  ResearchChatCardRowItem
} from './research-chat-card-types'

/**
 * The chat's card layer, in the order it reads: every card still waiting, and a receipt in the
 * place of each one decided. A card with a receipt is decided whatever its record says now, and
 * a receipt outlives its record, so a decision stays in the transcript after the record is gone.
 */
export function researchChatCardRows(input: {
  cards: readonly ResearchChatCard[]
  receipts: Readonly<Record<string, ResearchChatCardReceipt>>
}): ResearchChatCardRowItem[] {
  const rows = new Map<string, ResearchChatCardRowItem>()
  for (const card of input.cards) {
    if (!rows.has(card.id) && input.receipts[card.id] === undefined) {
      rows.set(card.id, { id: card.id, at: card.at, kind: 'card', card })
    }
  }
  for (const receipt of Object.values(input.receipts)) {
    rows.set(receipt.id, { id: receipt.id, at: receipt.at, kind: 'receipt', receipt })
  }
  return [...rows.values()].toSorted(
    (left, right) => left.at - right.at || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  )
}
