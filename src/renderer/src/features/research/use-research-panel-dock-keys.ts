import { useEffect } from 'react'
import { keybindingMatchesAction, type KeybindingActionId } from '../../../../shared/keybindings'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/app-keyboard-router'
import { getShortcutPlatform } from '@/lib/shortcut-platform'
import { useAppStore } from '@/store'
import { closeResearchPanelTabs } from './research-panel-close'
import { toggleResearchPanelDock } from './research-panel-dock-collapse'
import { reopenClosedResearchPanel, researchPanelDockLayout } from './research-panel-dock-store'
import {
  cycleResearchPanelTabFrom,
  focusResearchPanelTab,
  researchPanelColumnIdOf
} from './research-panel-tab-cycle'
import { researchHubKeyFocus } from './use-research-hub-chat-tab-keys'

type DockKey = 'close' | 'reopen' | 'previous' | 'next'

const DOCK_KEYS: readonly (readonly [KeybindingActionId, DockKey])[] = [
  ['tab.close', 'close'],
  ['tab.reopenClosed', 'reopen'],
  ['research.panels.previousTab', 'previous'],
  ['research.panels.nextTab', 'next']
]

/**
 * The dock's own keys while the keyboard is in it, as the person bound them: the close-tab chord
 * (⌘W) closes the column's shown tab, the reopen chord (⌘⇧T) brings back the project's last
 * closed panel, and the panel-tab chords (⌘⌥← ⌘⌥→) show the column's previous or next tab. In the
 * chat the first two act on chat tabs instead.
 */
export function useResearchPanelDockKeys(projectKey: string | null): void {
  useEffect(() => {
    if (!projectKey) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const state = useAppStore.getState()
      if (
        event.defaultPrevented ||
        event.isComposing ||
        state.activeView !== 'research-hub' ||
        researchHubKeyFocus(event.target) !== 'panel'
      ) {
        return
      }
      const platform = getShortcutPlatform()
      const key = DOCK_KEYS.find(([actionId]) =>
        keybindingMatchesAction(actionId, event, platform, state.keybindings, { context: 'app' })
      )?.[1]
      // Why repeats only for tabs: a held ⌘W or ⌘⇧T would close or reopen one panel per repeat.
      if (!key || (event.repeat && (key === 'close' || key === 'reopen'))) {
        return
      }
      const element = event.target instanceof Element ? event.target : null
      if (key === 'previous' || key === 'next') {
        if (cycleResearchPanelTabFrom(projectKey, element, key === 'next' ? 1 : -1)) {
          event.preventDefault()
        }
        return
      }
      event.preventDefault()
      if (key === 'reopen') {
        const reopened = reopenClosedResearchPanel({ projectKey })
        const column = reopened
          ? researchPanelDockLayout(projectKey).columns.find((entry) =>
              entry.panelIds.includes(reopened)
            )
          : undefined
        if (reopened && column) {
          focusResearchPanelTab(column.id, reopened)
        }
        return
      }
      const columnId = researchPanelColumnIdOf(element)
      const column = researchPanelDockLayout(projectKey).columns.find(
        (entry) => entry.id === columnId
      )
      if (column) {
        closeResearchPanelTabs(column.activeId, projectKey)
        keepKeyboardInDock(projectKey, column.id)
      }
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [projectKey])
}

/** After ⌘W, the keyboard stays on the column's new shown tab (or the next column's), so ⌘⇧T works. */
function keepKeyboardInDock(projectKey: string, columnId: string): void {
  const layout = researchPanelDockLayout(projectKey)
  const column =
    layout.columns.find((entry) => entry.id === columnId) ??
    layout.columns.find((entry) => entry.id === layout.focusedColumnId)
  if (column) {
    focusResearchPanelTab(column.id, column.activeId)
  }
}

/**
 * The fold chord (⌘⌥\, as the person bound it) folds the dock away or back from anywhere in the
 * hub: the chat, a panel, the sidebar. Menus and dialogs keep their keys.
 */
export function useResearchPanelDockToggleKey(projectKey: string | null): void {
  useEffect(() => {
    if (!projectKey) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const state = useAppStore.getState()
      if (
        event.defaultPrevented ||
        event.isComposing ||
        state.activeView !== 'research-hub' ||
        researchHubKeyFocus(event.target) === 'away' ||
        !keybindingMatchesAction(
          'research.panels.toggleDock',
          event,
          getShortcutPlatform(),
          state.keybindings,
          { context: 'app' }
        )
      ) {
        return
      }
      event.preventDefault()
      if (!event.repeat) {
        toggleResearchPanelDock(projectKey)
      }
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [projectKey])
}
