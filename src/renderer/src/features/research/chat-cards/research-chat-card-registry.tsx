import type { ComponentType, ReactNode } from 'react'
import type {
  ResearchChatCard,
  ResearchChatCardChat,
  ResearchChatCardKind,
  ResearchChatCardOf,
  ResearchChatCardProps
} from './research-chat-card-types'

type CardRenderer = (
  card: ResearchChatCard,
  chat: ResearchChatCardChat,
  decided: (receipt: string) => void
) => ReactNode

const renderers = new Map<ResearchChatCardKind, CardRenderer>()

/** Any card, as far as its kind can be read from it. */
type ResearchChatCardLike = { id: string; kind: ResearchChatCardKind; at: number; data: unknown }

function isCardOfKind<K extends ResearchChatCardKind>(
  card: ResearchChatCardLike,
  kind: K
): card is ResearchChatCardOf<K> {
  return card.kind === kind
}

/**
 * Says how one kind of card draws. Registering a kind again replaces it, so a surface can draw
 * a card its own way. A card whose kind has no component draws nothing.
 */
export function registerResearchChatCard<K extends ResearchChatCardKind>(
  kind: K,
  Component: ComponentType<ResearchChatCardProps<K>>
): void {
  renderers.set(kind, (card, chat, decided) =>
    isCardOfKind(card, kind) ? <Component card={card} chat={chat} decided={decided} /> : null
  )
}

export function hasResearchChatCard(kind: ResearchChatCardKind): boolean {
  return renderers.has(kind)
}

export function renderResearchChatCard(
  card: ResearchChatCard,
  chat: ResearchChatCardChat,
  decided: (receipt: string) => void
): ReactNode {
  return renderers.get(card.kind)?.(card, chat, decided) ?? null
}

/** For tests: forget every registration. */
export function clearResearchChatCards(): void {
  renderers.clear()
}
