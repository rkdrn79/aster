import { create } from 'zustand'
import { z } from 'zod'
import { RESEARCH_CHAT_CARD_KINDS, type ResearchChatCardReceipt } from './research-chat-card-types'

// What the cards of each chat remember on this machine: the receipts of decided ones, and when a
// record without a time of its own was first seen, so its card keeps its place in the transcript.

const STORAGE_KEY = 'aster.research-chat-cards.v1'
const MAX_CHATS = 40
const MAX_ENTRIES_PER_CHAT = 120

export type ResearchChatCardMemory = {
  receipts: Record<string, ResearchChatCardReceipt>
  firstSeen: Record<string, number>
  /** When the chat was last written, so the oldest chats are dropped first. */
  touchedAt: number
}

type CardStoreState = {
  chats: Record<string, ResearchChatCardMemory>
  /** Changes when a card wrote a record (not kept on disk), so the sources read it again. */
  refreshTick: number
  refreshSources: () => void
  recordReceipt: (sessionId: string, receipt: ResearchChatCardReceipt) => void
  /** The time each id first appeared in this chat; unseen ids are stamped with `now`. */
  noteSeen: (sessionId: string, ids: readonly string[], now?: number) => void
  forgetChat: (sessionId: string) => void
}

const receiptSchema = z.object({
  id: z.string(),
  kind: z.enum(RESEARCH_CHAT_CARD_KINDS),
  at: z.number(),
  decidedAt: z.number(),
  text: z.string()
})
const chatMemorySchema = z.object({
  receipts: z.record(z.string(), receiptSchema).catch({}),
  firstSeen: z.record(z.string(), z.number()).catch({}),
  touchedAt: z.number().catch(0)
})
const storedChatsSchema = z.record(z.string(), chatMemorySchema)

/** What storage held, as far as it can be read; a damaged entry is dropped, not fatal. */
export function parseResearchChatCardMemory(
  raw: string | null
): Record<string, ResearchChatCardMemory> {
  if (!raw) {
    return {}
  }
  try {
    const parsed = storedChatsSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : {}
  } catch {
    return {}
  }
}

function load(): Record<string, ResearchChatCardMemory> {
  try {
    return parseResearchChatCardMemory(localStorage.getItem(STORAGE_KEY))
  } catch {
    return {}
  }
}

function newest<T>(entries: Record<string, T>, time: (entry: T) => number, keep: number) {
  return Object.fromEntries(
    Object.entries(entries)
      .toSorted(([, left], [, right]) => time(right) - time(left))
      .slice(0, keep)
  )
}

/** The oldest entries go first, so the store stays small however long a project runs. */
export function trimResearchChatCardMemory(
  chats: Record<string, ResearchChatCardMemory>
): Record<string, ResearchChatCardMemory> {
  const kept = newest(chats, (chat) => chat.touchedAt, MAX_CHATS)
  return Object.fromEntries(
    Object.entries(kept).map(([sessionId, chat]) => [
      sessionId,
      {
        ...chat,
        receipts: newest(chat.receipts, (receipt) => receipt.decidedAt, MAX_ENTRIES_PER_CHAT),
        firstSeen: newest(chat.firstSeen, (seen) => seen, MAX_ENTRIES_PER_CHAT)
      }
    ])
  )
}

function save(chats: Record<string, ResearchChatCardMemory>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(chats))
  } catch {
    // Why: without storage a receipt lasts until the window closes, which is still the session.
  }
}

const EMPTY_CHAT: ResearchChatCardMemory = { receipts: {}, firstSeen: {}, touchedAt: 0 }

function withChat(
  state: CardStoreState,
  sessionId: string,
  change: (chat: ResearchChatCardMemory) => ResearchChatCardMemory
): Pick<CardStoreState, 'chats'> {
  const chats = trimResearchChatCardMemory({
    ...state.chats,
    [sessionId]: { ...change(state.chats[sessionId] ?? EMPTY_CHAT), touchedAt: Date.now() }
  })
  save(chats)
  return { chats }
}

export const useResearchChatCardStore = create<CardStoreState>((set) => ({
  chats: load(),
  refreshTick: 0,
  refreshSources: () => set((state) => ({ refreshTick: state.refreshTick + 1 })),
  recordReceipt: (sessionId, receipt) =>
    set((state) =>
      withChat(state, sessionId, (chat) => ({
        ...chat,
        receipts: { ...chat.receipts, [receipt.id]: receipt }
      }))
    ),
  noteSeen: (sessionId, ids, now = Date.now()) =>
    set((state) => {
      const known = state.chats[sessionId]?.firstSeen ?? {}
      const fresh = ids.filter((id) => known[id] === undefined)
      if (fresh.length === 0) {
        return state
      }
      return withChat(state, sessionId, (chat) => ({
        ...chat,
        firstSeen: { ...chat.firstSeen, ...Object.fromEntries(fresh.map((id) => [id, now])) }
      }))
    }),
  forgetChat: (sessionId) =>
    set((state) => {
      const { [sessionId]: _gone, ...rest } = state.chats
      save(rest)
      return { chats: rest }
    })
}))

const NO_RECEIPTS: Record<string, ResearchChatCardReceipt> = {}
const NO_SEEN: Record<string, number> = {}

export function researchChatReceipts(
  chats: Record<string, ResearchChatCardMemory>,
  sessionId: string
): Record<string, ResearchChatCardReceipt> {
  return chats[sessionId]?.receipts ?? NO_RECEIPTS
}

export function researchChatFirstSeen(
  chats: Record<string, ResearchChatCardMemory>,
  sessionId: string
): Record<string, number> {
  return chats[sessionId]?.firstSeen ?? NO_SEEN
}
