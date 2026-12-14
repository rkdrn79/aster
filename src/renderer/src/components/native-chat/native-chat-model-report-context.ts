import { createContext } from 'react'

/**
 * Told the model a chat's composer shows, by a surface that names it elsewhere too (the research
 * hub's header chip). Null where nobody listens; the label is null until the host names one.
 */
export const NativeChatModelReportContext = createContext<((label: string | null) => void) | null>(
  null
)
