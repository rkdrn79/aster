import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import {
  NativeChatHostRowsContext,
  type NativeChatHostRow
} from '@/components/native-chat/native-chat-host-rows'
import { researchConversationHome } from '../research-conversation-home'
import { researchChatIsSubtask } from '../research-chat-branches'
import { useResearchLibrary } from '../research-library-store'
import { useResearchRecords } from '../research-records-store'
import { selectLibraryScopeKeyParts } from '../research-workspace-context'
import { registerResearchChatCards } from './register-research-chat-cards'
import { ResearchChatCardRow } from './research-chat-card-row'
import { researchChatCardRows } from './research-chat-card-rows'
import {
  researchChatCardScopeForHome,
  type ResearchChatCardScope
} from './research-chat-card-sources'
import { researchChatReceipts, useResearchChatCardStore } from './research-chat-card-store'
import type {
  ResearchChatCardChat,
  ResearchChatCardKind,
  ResearchChatCardRowItem
} from './research-chat-card-types'
import { useResearchChatCardSources } from './use-chat-card-sources'

const NO_ROWS: readonly NativeChatHostRow[] = []
// Heights to reserve before a row is measured: a one-line receipt, and a card with its actions.
const RECEIPT_ROW_PX = 32
const CARD_ROW_PX = 164
const NO_KINDS: ResearchChatCardScope = {
  kinds: new Set(),
  experimentId: null,
  adoptsOrphanWatches: false
}

/** The host rows of one chat's cards: each row draws its card, or the receipt it left. */
export function researchChatHostRows(
  items: readonly ResearchChatCardRowItem[],
  chat: ResearchChatCardChat
): readonly NativeChatHostRow[] {
  if (items.length === 0) {
    return NO_ROWS
  }
  return items.map((item) => ({
    id: item.id,
    at: item.at,
    // Why: a receipt from before the loaded history would pile up at the top of the transcript.
    skipBeforeLoaded: item.kind === 'receipt',
    estimatedHeight: item.kind === 'receipt' ? RECEIPT_ROW_PX : CARD_ROW_PX,
    node: <ResearchChatCardRow item={item} chat={chat} />
  }))
}

/** Changes each time the chat's agent finishes a turn, which is when it may have written records. */
function useTurnEndCount(isWorking: boolean): number {
  const [count, setCount] = useState(0)
  const was = useRef(isWorking)
  useEffect(() => {
    if (was.current && !isWorking) {
      setCount((value) => value + 1)
    }
    was.current = isWorking
  }, [isWorking])
  return count
}

function ActiveResearchChatCards({
  chat,
  isVisible,
  isWorking,
  only,
  children
}: {
  chat: ResearchChatCardChat
  isVisible: boolean
  isWorking: boolean
  only: string
  children: React.ReactNode
}): React.JSX.Element {
  useEffect(() => {
    registerResearchChatCards()
    void useResearchRecords.getState().load()
    void useResearchLibrary.getState().load()
  }, [])
  const records = useResearchRecords((state) => state.document)
  const library = useResearchLibrary((state) => state.document)
  const { hostId, workspaceId, sessionId } = chat
  const home = researchConversationHome(records, library, hostId, workspaceId, sessionId)
  const subtask = researchChatIsSubtask(records, { hostId, workspaceId }, sessionId)
  const homeKey = JSON.stringify(home)
  // Why not `home`: it is a new object every render; its content is what decides.
  const scope = useMemo(() => {
    if (subtask) {
      return NO_KINDS
    }
    const full = researchChatCardScopeForHome(JSON.parse(homeKey))
    // Why narrowed, not filtered later: a kind left out here is never read from the host.
    return only
      ? {
          ...full,
          kinds: new Set([...full.kinds].filter((kind) => only.split(',').includes(kind)))
        }
      : full
  }, [subtask, homeKey, only])
  const turns = useTurnEndCount(isWorking)
  const cards = useResearchChatCardSources({ chat, scope, enabled: isVisible, refreshKey: turns })
  const chats = useResearchChatCardStore((state) => state.chats)
  const receipts = researchChatReceipts(chats, sessionId)
  const rows = useMemo(
    () => researchChatHostRows(researchChatCardRows({ cards, receipts }), chat),
    [cards, receipts, chat]
  )
  return (
    <NativeChatHostRowsContext.Provider value={rows}>{children}</NativeChatHostRowsContext.Provider>
  )
}

/**
 * Puts a project's decisions that wait on the person into this chat as cards: a proposal to
 * approve, a claim that no longer matches, a figure change to keep. Nothing here is sent to the
 * model; a card draws from the harness's records and decides through the calls the pages make.
 * A chat outside a research project draws nothing and reads nothing.
 */
export function ResearchChatCardsProvider({
  sessionId,
  workspaceId,
  isVisible,
  isWorking,
  only,
  children
}: {
  sessionId: string
  workspaceId: string | null | undefined
  isVisible: boolean
  isWorking: boolean
  /** Draw only these kinds of card (a chat with no messages yet shows one kind). */
  only?: readonly ResearchChatCardKind[]
  children: React.ReactNode
}): React.JSX.Element {
  const researchUi = useAppStore((state) => state.settings?.researchUiEnabled === true)
  const hostId = useAppStore((state) => selectLibraryScopeKeyParts(state, workspaceId)?.hostId)
  const workspacePath = useAppStore(
    (state) => selectLibraryScopeKeyParts(state, workspaceId)?.workspacePath
  )
  const chat = useMemo<ResearchChatCardChat | null>(
    () =>
      researchUi && workspaceId && hostId && workspacePath
        ? { sessionId, hostId, workspaceId, workspacePath }
        : null,
    [researchUi, sessionId, hostId, workspaceId, workspacePath]
  )
  if (!chat) {
    return <>{children}</>
  }
  return (
    <ActiveResearchChatCards
      chat={chat}
      isVisible={isVisible}
      isWorking={isWorking}
      only={only?.join(',') ?? ''}
    >
      {children}
    </ActiveResearchChatCards>
  )
}
