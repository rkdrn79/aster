import { useEffect, useRef } from 'react'
import { keybindingMatchesAction, type KeybindingOverrides } from '../../../../shared/keybindings'
import { matchesRecentTabSwitcherChord } from '../../../../shared/window-shortcut-policy'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/app-keyboard-router'
import { isEventTargetInsideFloatingWorkspacePanel } from '@/lib/floating-workspace-terminal-actions'
import { claimForegroundShortcuts } from '@/lib/foreground-shortcut-owner'
import { getShortcutPlatform } from '@/lib/shortcut-platform'
import { useAppStore } from '@/store'

/**
 * Where the keyboard is while the hub is on screen. The chat (its column and header, or nothing
 * focused) owns ⌘W; a panel in the dock does not. Menus, dialogs and the floating terminal keep
 * their keys.
 */
export type ResearchHubKeyFocus = 'chat' | 'panel' | 'elsewhere' | 'away'

export type ResearchHubTabCommand =
  | { kind: 'cycle'; direction: 1 | -1 }
  | { kind: 'close' }
  | { kind: 'new' }
  | { kind: 'reopen' }
  /** The key is the hub's, so the Workbench behind it must not act, but here it does nothing. */
  | { kind: 'hold' }

export function researchHubKeyFocus(target: EventTarget | null): ResearchHubKeyFocus {
  const element = target instanceof Element ? target : null
  if (!element || element === document.body || element === document.documentElement) {
    return 'chat'
  }
  // Why: a click on an empty stretch of the page focuses the split row's main column, which holds the hub.
  if (element.hasAttribute('data-research-split-column')) {
    return 'chat'
  }
  if (
    element.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]') ||
    isEventTargetInsideFloatingWorkspacePanel(element)
  ) {
    return 'away'
  }
  if (element.closest('[data-research-panel-dock]')) {
    return 'panel'
  }
  return element.closest('[data-research-hub]') ? 'chat' : 'elsewhere'
}

/**
 * The tab command a key asks of the hub. The chords are the Workbench's own, so a person's
 * rebinding carries over: ⌃Tab / ⌃⇧Tab (recent-tab switcher) cycle, the close-tab chord (⌘W)
 * closes the shown chat's tab, the new-terminal chord (⌘T) starts a chat and the reopen-closed
 * chord (⌘⇧T) brings back the last closed one (in a panel, the dock's last closed panel). ⌘N stays
 * "new workspace" everywhere.
 */
export function researchHubTabCommand(
  event: KeyboardEvent,
  platform: NodeJS.Platform,
  keybindings: KeybindingOverrides | undefined,
  focus: ResearchHubKeyFocus
): ResearchHubTabCommand | null {
  if (focus === 'away' || event.isComposing) {
    return null
  }
  if (matchesRecentTabSwitcherChord(event, platform, keybindings)) {
    return { kind: 'cycle', direction: event.shiftKey ? -1 : 1 }
  }
  const app = { context: 'app' } as const
  if (keybindingMatchesAction('tab.close', event, platform, keybindings, app)) {
    return focus === 'chat' ? { kind: 'close' } : { kind: 'hold' }
  }
  if (keybindingMatchesAction('tab.newTerminal', event, platform, keybindings, app)) {
    return { kind: 'new' }
  }
  if (keybindingMatchesAction('tab.reopenClosed', event, platform, keybindings, app)) {
    // Why hold in a panel: there the dock reopens its own last closed panel.
    return focus === 'panel' ? { kind: 'hold' } : { kind: 'reopen' }
  }
  return null
}

/** The hub's tab keys while it is the page on screen; the Workbench behind it yields them. */
export function useResearchHubChatTabKeys(
  enabled: boolean,
  run: (command: Exclude<ResearchHubTabCommand, { kind: 'hold' }>) => void
): void {
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  })
  useEffect(() => {
    if (!enabled) {
      return
    }
    const commandFor = (event: KeyboardEvent): ResearchHubTabCommand | null => {
      const state = useAppStore.getState()
      if (state.activeView !== 'research-hub') {
        return null
      }
      return researchHubTabCommand(
        event,
        getShortcutPlatform(),
        state.keybindings,
        researchHubKeyFocus(event.target)
      )
    }
    const release = claimForegroundShortcuts((event) => commandFor(event) !== null)
    const onKeyDown = (event: KeyboardEvent): void => {
      const command = commandFor(event)
      if (!command || command.kind === 'hold') {
        return
      }
      event.preventDefault()
      // Why once: a held chord would otherwise flip through every chat or start one per repeat.
      if (!event.repeat) {
        runRef.current(command)
      }
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => {
      release()
      removeAppKeyListener('keydown', onKeyDown)
    }
  }, [enabled])
}
