import {
  getEffectiveKeybindingsForAction,
  getKeybindingConflictIdentity
} from '../../../../shared/keybindings'
import { getShortcutPlatform } from '@/lib/shortcut-platform'
import { useAppStore } from '@/store'
import { researchPanelColumnOf } from './research-panel-dock-layout'
import { researchPanelTabBeside } from './research-panel-dock-layout-edit'
import {
  activateResearchPanel,
  currentResearchPanelProjectKey,
  researchPanelDockLayout
} from './research-panel-dock-store'
import { focusResearchPanel, useResearchPanelFocus } from './research-panel-focus'
import { researchHubKeyFocus } from './use-research-hub-chat-tab-keys'

/** The dock column an element sits in, by its id. */
export function researchPanelColumnIdOf(element: Element | null): string | null {
  return (
    element?.closest('[data-research-panel-column]')?.getAttribute('data-research-panel-column') ??
    null
  )
}

/** Puts the keyboard on a column's tab for this panel, so the next dock key acts there too. */
export function focusResearchPanelTab(columnId: string, panelId: string): void {
  requestAnimationFrame(() =>
    document
      .querySelector<HTMLElement>(
        `[data-research-panel-column="${columnId}"] [data-research-panel-tab="${panelId}"] [role="tab"]`
      )
      ?.focus()
  )
}

/**
 * Shows the tab `step` places from a panel in its column, wrapping around. A column that fills
 * the hub (Focus) keeps filling it with the tab now shown. Null when the panel is alone.
 */
export function showResearchPanelTabBeside(
  projectKey: string,
  panelId: string,
  step: 1 | -1
): string | null {
  const layout = researchPanelDockLayout(projectKey)
  const next = researchPanelTabBeside(layout, panelId, step)
  if (!next) {
    return null
  }
  activateResearchPanel(next, { projectKey })
  const focused = useResearchPanelFocus.getState().focused
  if (
    focused?.projectKey === projectKey &&
    researchPanelColumnOf(layout, panelId)?.panelIds.includes(focused.panelId)
  ) {
    focusResearchPanel(projectKey, next)
  }
  return next
}

/**
 * ⌘⌥← / ⌘⌥→ with the keyboard in a dock column: shows its previous or next tab and moves the
 * keyboard to it. True when the key was the dock's (focus was in a column), even with one tab.
 */
export function cycleResearchPanelTabFrom(
  projectKey: string | null,
  element: Element | null,
  step: 1 | -1
): boolean {
  const columnId = researchPanelColumnIdOf(element)
  const column = researchPanelDockLayout(projectKey).columns.find((entry) => entry.id === columnId)
  if (!projectKey || !column) {
    return false
  }
  const next = showResearchPanelTabBeside(projectKey, column.activeId, step)
  if (next) {
    focusResearchPanelTab(column.id, next)
  }
  return true
}

/**
 * Main claims the history chord (⌘⌥← / ⌘⌥→ by default) before the page sees the key, so it
 * arrives as "go back" or "go forward". While the panel-tab keys share that chord and the keyboard
 * is in the dock, it switches the column's tabs instead; elsewhere it stays history.
 */
export function cycleResearchPanelTabOnHistoryChord(direction: 'back' | 'forward'): boolean {
  const state = useAppStore.getState()
  const active = document.activeElement
  if (state.activeView !== 'research-hub' || researchHubKeyFocus(active) !== 'panel') {
    return false
  }
  const platform = getShortcutPlatform()
  const tabKeys = getEffectiveKeybindingsForAction(
    direction === 'back' ? 'research.panels.previousTab' : 'research.panels.nextTab',
    platform,
    state.keybindings
  )
  const historyKeys = getEffectiveKeybindingsForAction(
    direction === 'back' ? 'worktree.history.back' : 'worktree.history.forward',
    platform,
    state.keybindings
  )
  const history = new Set(
    historyKeys.map((binding) => getKeybindingConflictIdentity(binding, platform))
  )
  if (!tabKeys.some((binding) => history.has(getKeybindingConflictIdentity(binding, platform)))) {
    return false
  }
  return cycleResearchPanelTabFrom(
    currentResearchPanelProjectKey(),
    active,
    direction === 'back' ? -1 : 1
  )
}
