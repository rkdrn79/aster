import { createContext, type ReactNode } from 'react'

/**
 * What a hosting surface shows in a chat with no messages yet, in place of the generic "Start a
 * chat" copy (the research hub names its project and offers starters). Null keeps the default.
 */
export const NativeChatEmptyStateContext = createContext<ReactNode>(null)
