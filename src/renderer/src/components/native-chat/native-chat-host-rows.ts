// Rows a host puts in the transcript that are not the conversation: local UI tied to this chat and
// placed by time, never sent to the model. The chat knows nothing of what they show.

import { createContext, type ReactNode } from 'react'
import type { NativeChatTranscriptSlot } from './native-chat-transcript-slots'

export type NativeChatHostRow = {
  /** Unique within the chat and stable while the row is there. */
  id: string
  /** Epoch ms the row is anchored at: it sits after the last message produced at or before it. */
  at: number
  node: ReactNode
  /** Height to reserve before the row has been measured. */
  estimatedHeight?: number
  /** Left out while older history is unloaded and the row is older than what is loaded: it
   *  belongs to a stretch the reader cannot see, and would pile up above the first message. */
  skipBeforeLoaded?: boolean
}

/** A host row as the transcript's windowing counts it. */
export type NativeChatHostRowSlot = {
  kind: 'host'
  id: string
  at: number
  node: ReactNode
  /** Always the conversation's own level: a host row never opens inside a subagent's section. */
  depth: 0
  /** In no turn: the outline rail lights what the reader is on by the messages around it. */
  turnKey: undefined
  estimatedHeight: number
}

const NO_ROWS: readonly NativeChatHostRow[] = []

/** The host's rows for the chat below it; empty for a chat whose host draws none. */
export const NativeChatHostRowsContext = createContext<readonly NativeChatHostRow[]>(NO_ROWS)

export const NATIVE_CHAT_HOST_ROW_FALLBACK_PX = 88

// Why a cache: the slots are rebuilt on every streamed token, and a new slot object per row would
// re-render every card with it. The row object is the host's own and changes only when it does.
const slotByRow = new WeakMap<NativeChatHostRow, NativeChatHostRowSlot>()

function hostRowSlot(row: NativeChatHostRow): NativeChatHostRowSlot {
  const known = slotByRow.get(row)
  if (known) {
    return known
  }
  const slot: NativeChatHostRowSlot = {
    kind: 'host',
    id: row.id,
    at: row.at,
    node: row.node,
    depth: 0,
    turnKey: undefined,
    estimatedHeight: row.estimatedHeight ?? NATIVE_CHAT_HOST_ROW_FALLBACK_PX
  }
  slotByRow.set(row, slot)
  return slot
}

function isConversationMessage(slot: NativeChatTranscriptSlot | undefined): boolean {
  return slot?.kind === 'message' && slot.depth === 0
}

/**
 * Puts each host row after the last conversation message produced at or before its time. A row
 * older than every message opens the transcript. Rows that tie keep their id order, and a row
 * never lands inside the subagent sections that follow a message: they stay with it.
 */
export function mergeNativeChatHostRows(
  slots: readonly NativeChatTranscriptSlot[],
  rows: readonly NativeChatHostRow[],
  olderHistoryUnloaded = false
): NativeChatTranscriptSlot[] {
  if (rows.length === 0) {
    return slots.slice()
  }
  const merged = slots.slice()
  const ordered = rows.toSorted(
    (left, right) => left.at - right.at || (left.id < right.id ? -1 : 1)
  )
  for (const row of ordered) {
    let after = -1
    let firstLoaded: number | null = null
    // A message with no time sorts before any time, and holds the time of the one before it.
    let reached = Number.NEGATIVE_INFINITY
    for (const [index, slot] of merged.entries()) {
      if (slot.kind === 'message' && slot.depth === 0) {
        const timestamp = slot.message.timestamp
        if (timestamp !== null) {
          firstLoaded = firstLoaded === null ? timestamp : Math.min(firstLoaded, timestamp)
          reached = timestamp
        }
        if (reached <= row.at) {
          after = index
        }
      }
    }
    if (
      row.skipBeforeLoaded &&
      olderHistoryUnloaded &&
      firstLoaded !== null &&
      row.at < firstLoaded
    ) {
      continue
    }
    let position = after + 1
    // Past what belongs to that message (its sections, rows already placed there), up to the next.
    while (position < merged.length && !isConversationMessage(merged[position])) {
      position += 1
    }
    merged.splice(position, 0, hostRowSlot(row))
  }
  return merged
}
