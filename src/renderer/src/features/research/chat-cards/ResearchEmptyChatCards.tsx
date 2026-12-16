import { useContext } from 'react'
import { NativeChatHostRowsContext } from '@/components/native-chat/native-chat-host-rows'
import type { ResearchChatCardKind } from './research-chat-card-types'
import { ResearchChatCardsProvider } from './ResearchChatCardsProvider'

// A chat with no messages has no transcript to place cards in, but a person who closed a chat that
// waited on jobs and opened a fresh one is in exactly such a chat, and the kept results are what
// they need to see. Only that card is drawn here: the others (a proposal, a claim) belong among
// the messages they came from, and reading their records for every new chat would cost more than
// it says.
const EMPTY_CHAT_KINDS: readonly ResearchChatCardKind[] = ['watch-parked']

function CardsAboveEmptyState({ children }: { children: React.ReactNode }): React.JSX.Element {
  const rows = useContext(NativeChatHostRowsContext)
  if (rows.length === 0) {
    return <>{children}</>
  }
  return (
    <div
      data-research-empty-chat-cards=""
      className="scrollbar-sleek flex h-full min-h-0 w-full flex-col overflow-y-auto"
    >
      <div className="mx-auto w-full max-w-md shrink-0 space-y-2 px-4 pt-3">
        {rows.map((row) => (
          <div key={row.id}>{row.node}</div>
        ))}
      </div>
      <div className="min-h-64 flex-1">{children}</div>
    </div>
  )
}

/**
 * The cards a chat with no messages yet shows, above its empty state (the project's starters, or
 * the plain "start a chat" copy), which keeps the rest of the pane and its centring.
 */
export function ResearchEmptyChatCards({
  sessionId,
  workspaceId,
  isVisible,
  children
}: {
  sessionId: string
  workspaceId: string | null | undefined
  isVisible: boolean
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <ResearchChatCardsProvider
      sessionId={sessionId}
      workspaceId={workspaceId}
      isVisible={isVisible}
      isWorking={false}
      only={EMPTY_CHAT_KINDS}
    >
      <CardsAboveEmptyState>{children}</CardsAboveEmptyState>
    </ResearchChatCardsProvider>
  )
}
