import { useCallback } from 'react'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { renderResearchChatCard } from './research-chat-card-registry'
import { researchChatCardTime } from './research-chat-card-frame'
import { useResearchChatCardStore } from './research-chat-card-store'
import type {
  ResearchChatCardChat,
  ResearchChatCardReceipt,
  ResearchChatCardRowItem
} from './research-chat-card-types'

/** A decided card, collapsed to one line that keeps its place in the transcript. */
export function ResearchChatCardReceiptLine({
  receipt
}: {
  receipt: ResearchChatCardReceipt
}): React.JSX.Element {
  // Why: the provider keeps one element per row, so a language switch re-draws a row only if it
  // listens for it, and its time reads in the language that was on when it was drawn.
  useTranslation()
  return (
    <p
      role="status"
      data-research-chat-card-receipt=""
      className="flex items-center gap-2 px-1 py-1 text-xs text-muted-foreground"
    >
      <Check className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
      <span className="min-w-0 truncate" title={receipt.text}>
        {receipt.text}
      </span>
      <span className="shrink-0 tabular-nums">{researchChatCardTime(receipt.decidedAt)}</span>
    </p>
  )
}

/** One row of the chat's card layer: the registered card, or the receipt it left. */
export function ResearchChatCardRow({
  item,
  chat
}: {
  item: ResearchChatCardRowItem
  chat: ResearchChatCardChat
}): React.JSX.Element | null {
  // Why: see the receipt line; the card inside is made fresh on each draw, so it follows too.
  useTranslation()
  const recordReceipt = useResearchChatCardStore((state) => state.recordReceipt)
  const { sessionId } = chat
  const card = item.kind === 'card' ? item.card : null
  const decided = useCallback(
    (text: string) => {
      if (card) {
        recordReceipt(sessionId, {
          id: card.id,
          kind: card.kind,
          at: card.at,
          decidedAt: Date.now(),
          text
        })
      }
    },
    [card, recordReceipt, sessionId]
  )
  if (item.kind === 'receipt') {
    return <ResearchChatCardReceiptLine receipt={item.receipt} />
  }
  return <>{renderResearchChatCard(item.card, chat, decided)}</>
}
