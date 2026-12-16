import { createContext, useContext } from 'react'

/**
 * Set when a sidebar panel (files, source control) is hosted outside the right sidebar, such as a
 * research hub panel: whether it is on screen there stands in for the sidebar being open on its tab.
 */
export type SidebarPanelHost = {
  visible: boolean
  /** The host's own bar; the panel's header actions go there instead of a row of their own. */
  toolbarSlot?: HTMLElement | null
}

export const SidebarPanelHostContext = createContext<SidebarPanelHost | null>(null)

export function useSidebarPanelHost(): SidebarPanelHost | null {
  return useContext(SidebarPanelHostContext)
}
