import { createContext, useContext, type ReactNode } from 'react'

/**
 * What a window without a title bar of its own puts in a research page's header row: room for the
 * window controls, and its few window-level controls at either end. A project window's header is
 * its title bar, so it needs no second bar above the page.
 */
export type ResearchPageHeaderChrome = {
  /** Left padding, e.g. clear of the macOS traffic lights. */
  leftInset: string
  rightInset: string
  /** Before the page's heading (the project's name). */
  leading?: ReactNode
  /** After the page's actions (Open in main window). */
  trailing?: ReactNode
}

export const ResearchPageHeaderChromeContext = createContext<ResearchPageHeaderChrome | null>(null)

export function useResearchPageHeaderChrome(): ResearchPageHeaderChrome | null {
  return useContext(ResearchPageHeaderChromeContext)
}
