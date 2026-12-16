import { create } from 'zustand'

/**
 * Focus: one panel fills the hub (the chat and the other columns step aside, still mounted) until
 * Esc, ⌘. or its tab bar's button brings them back. Kept for the session only.
 */
export const useResearchPanelFocus = create<{
  focused: { projectKey: string; panelId: string } | null
}>(() => ({ focused: null }))

export function toggleResearchPanelFocus(projectKey: string, panelId: string): void {
  useResearchPanelFocus.setState((state) =>
    state.focused?.projectKey === projectKey && state.focused.panelId === panelId
      ? { focused: null }
      : { focused: { projectKey, panelId } }
  )
}

/** Moves focus to another panel of the project (the shown tab of the focused column changed). */
export function focusResearchPanel(projectKey: string, panelId: string): void {
  useResearchPanelFocus.setState({ focused: { projectKey, panelId } })
}

export function exitResearchPanelFocus(): void {
  useResearchPanelFocus.setState((state) => (state.focused ? { focused: null } : state))
}

/** The focused panel of this project's dock, while it is still open. */
export function useFocusedResearchPanel(
  projectKey: string | null,
  isOpen: (panelId: string) => boolean
): string | null {
  const focused = useResearchPanelFocus((state) => state.focused)
  return focused && focused.projectKey === projectKey && isOpen(focused.panelId)
    ? focused.panelId
    : null
}

/** A key press that belongs to the field, editor, canvas or terminal it was typed in. */
export function keyBelongsToTarget(event: KeyboardEvent): boolean {
  const target = event.target
  if (!(target instanceof Element)) {
    return false
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true
  }
  if (target.closest('input, textarea, select, .monaco-editor, .xterm, .excalidraw')) {
    return true
  }
  return Boolean(
    document.querySelector(
      '[role="menu"][data-state="open"], [role="dialog"][data-state="open"], [role="alertdialog"], [role="listbox"]'
    )
  )
}

/**
 * Esc on the hub's own controls outside the chat (a panel's list row, a tab, the header's
 * buttons) goes back to typing in the chat.
 */
export function isEscapeBackToChat(event: KeyboardEvent): boolean {
  const target = event.target
  return (
    event.key === 'Escape' &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    target instanceof Element &&
    target.closest('[data-research-hub]') !== null &&
    target.closest('[data-native-chat-root="true"]') === null &&
    !keyBelongsToTarget(event) &&
    // Why: an open popover closes on this Esc first. A tooltip (delayed-open or instant-open)
    // shows on every keyboard focus, so it does not hold the key back.
    document.querySelector('[data-radix-popper-content-wrapper] [data-state="open"]') === null
  )
}

/** ⌘. on a Mac, Ctrl+. elsewhere, with no other modifier. */
export function isPanelFocusChord(event: KeyboardEvent, isMac: boolean): boolean {
  const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  return mod && !event.altKey && !event.shiftKey && event.code === 'Period'
}
