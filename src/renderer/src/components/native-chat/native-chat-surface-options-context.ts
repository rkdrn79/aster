import { createContext } from 'react'

/** Readouts a hosting surface turns on for its chat, e.g. the research hub's long-chat outline. */
export type NativeChatSurfaceOptions = {
  /** The rail lists each user message's heading instead of ticks, where there is room. */
  outline: boolean
  /** The context ring also prints its percentage. */
  contextPercent: boolean
}

/** Fewer user messages than this keep the tick rail even where the outline is on. */
export const NATIVE_CHAT_OUTLINE_MIN_ITEMS = 3

export const NativeChatSurfaceOptionsContext = createContext<NativeChatSurfaceOptions>({
  outline: false,
  contextPercent: false
})
