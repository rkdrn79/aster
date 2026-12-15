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

/** ⌘. on a Mac, Ctrl+. elsewhere, with no other modifier. */
export function isPanelFocusChord(event: KeyboardEvent, isMac: boolean): boolean {
  const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  return mod && !event.altKey && !event.shiftKey && event.code === 'Period'
}
