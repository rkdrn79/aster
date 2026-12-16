import { RESEARCH_HUB_CHAT_PANEL_ID } from './ResearchHubChatTab'
import { researchPanelDockLayout, setResearchPanelDockCollapsed } from './research-panel-dock-store'
import { exitResearchPanelFocus, useResearchPanelFocus } from './research-panel-focus'

const COMPOSER =
  '[data-native-chat-root="true"] [contenteditable="true"], [data-native-chat-root="true"] textarea'

/** What had the keyboard in each project's dock when it folded, to hand it back on unfold. */
const keyboardBeforeFold = new Map<string, HTMLElement>()

/** After the fold: a keyboard left on nothing (or in the hidden dock) goes to the chat composer. */
function moveKeyboardOutOfFoldedDock(): void {
  requestAnimationFrame(() => {
    const active = document.activeElement
    const stranded =
      !active || active === document.body || active.closest('[data-research-panel-dock]') !== null
    if (stranded) {
      document
        .getElementById(RESEARCH_HUB_CHAT_PANEL_ID)
        ?.querySelector<HTMLElement>(COMPOSER)
        ?.focus()
    }
  })
}

/**
 * Folds the dock away: the chat takes the width, every panel stays mounted as it was (columns,
 * widths, shown tabs, unsaved files). A panel filling the hub steps back first. With the keyboard
 * in the dock it moves to the chat composer, and comes back to the same spot on unfold.
 */
export function collapseResearchPanelDock(projectKey: string): void {
  const layout = researchPanelDockLayout(projectKey)
  if (layout.columns.length === 0 || layout.collapsed) {
    return
  }
  if (useResearchPanelFocus.getState().focused?.projectKey === projectKey) {
    exitResearchPanelFocus()
  }
  const active = document.activeElement
  const keyboardInDock =
    active instanceof HTMLElement && active.closest('[data-research-panel-dock]') !== null
  if (keyboardInDock) {
    keyboardBeforeFold.set(projectKey, active)
  } else {
    keyboardBeforeFold.delete(projectKey)
  }
  setResearchPanelDockCollapsed(true, { projectKey })
  moveKeyboardOutOfFoldedDock()
}

/**
 * Unfolds the dock as it was, the person's own toggle (the button, the key, ⌘K). The keyboard
 * returns to where it was in the dock when it folded; otherwise it stays put.
 */
export function expandResearchPanelDock(projectKey: string): void {
  if (!researchPanelDockLayout(projectKey).collapsed) {
    return
  }
  setResearchPanelDockCollapsed(false, { projectKey })
  const previous = keyboardBeforeFold.get(projectKey)
  keyboardBeforeFold.delete(projectKey)
  if (previous) {
    // Why two frames: the dock is shown again on the next render, and a hidden element cannot focus.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (previous.isConnected) {
          previous.focus()
        }
      })
    )
  }
}

/** The one toggle behind the header button, ⌘⌥\ and ⌘K. True when the dock is now unfolded. */
export function toggleResearchPanelDock(projectKey: string): boolean {
  if (researchPanelDockLayout(projectKey).collapsed) {
    expandResearchPanelDock(projectKey)
    return true
  }
  collapseResearchPanelDock(projectKey)
  return false
}
