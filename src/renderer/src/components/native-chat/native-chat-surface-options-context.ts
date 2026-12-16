import { createContext } from 'react'

/** Readouts a hosting surface turns on for its chat, e.g. the research hub's long-chat outline. */
export type NativeChatSurfaceOptions = {
  /** The rail lists each user message's heading instead of ticks, where there is room. */
  outline: boolean
  /** The context ring also prints its percentage. */
  contextPercent: boolean
  /** The empty composer rests at one line (it still grows as the person types). */
  oneLineComposer?: boolean
  /** A turn that edited files ends with a "changed N files" row, counting the agent's own edit tools. */
  turnFiles?: boolean
}

/** Fewer user messages than this keep the tick rail even where the outline is on. */
export const NATIVE_CHAT_OUTLINE_MIN_ITEMS = 3

export const NativeChatSurfaceOptionsContext = createContext<NativeChatSurfaceOptions>({
  outline: false,
  contextPercent: false
})
