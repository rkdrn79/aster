import { useEffect } from 'react'
import { useAppStore } from '@/store'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/app-keyboard-router'
import { isEventTargetInsideFloatingWorkspacePanel } from '@/lib/floating-workspace-terminal-actions'
import { getShortcutPlatform } from '@/lib/shortcut-platform'
import { keybindingMatchesAction } from '../../../../shared/keybindings'

/** ⌘, opens Settings from the Research layout; terminals keep the key for the apps inside them. */
export function useResearchSettingsShortcut(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat || event.defaultPrevented || event.isComposing) {
        return
      }
      const state = useAppStore.getState()
      if (
        !keybindingMatchesAction(
          'research.settings',
          event,
          getShortcutPlatform(),
          state.keybindings
        )
      ) {
        return
      }
      const target = event.target instanceof Element ? event.target : null
      if (
        target?.closest('.xterm') ||
        isEventTargetInsideFloatingWorkspacePanel(event.target) ||
        state.activeView === 'settings' ||
        state.activeModal !== 'none'
      ) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      state.openSettingsPage()
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [enabled])
}
