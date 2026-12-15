// @vitest-environment happy-dom

import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type TestStore = {
  keybindings: Record<string, string[]>
  activeView: string
  activeModal: string
  openSettingsPage: () => void
}
const store = vi.hoisted<TestStore>(() => ({
  keybindings: {},
  activeView: 'research-hub',
  activeModal: 'none',
  openSettingsPage: () => {}
}))
vi.mock('@/store', () => ({
  useAppStore: Object.assign((select: (state: typeof store) => unknown) => select(store), {
    getState: () => store
  })
}))
vi.mock('@/lib/shortcut-platform', () => ({ getShortcutPlatform: () => 'darwin' }))
vi.mock('@/lib/floating-workspace-terminal-actions', () => ({
  isEventTargetInsideFloatingWorkspacePanel: () => false
}))

const { installAppKeyboardRouter } = await import('@/lib/app-keyboard-router')
const { useResearchSettingsShortcut } = await import('./use-research-settings-shortcut')

installAppKeyboardRouter(window)

let openSettings = vi.fn()

beforeEach(() => {
  openSettings = vi.fn()
  store.openSettingsPage = openSettings
  store.keybindings = {}
  store.activeView = 'research-hub'
  store.activeModal = 'none'
  document.body.innerHTML =
    '<textarea id="composer"></textarea><div class="xterm"><textarea id="term"></textarea></div>'
})

afterEach(() => {
  cleanup()
})

function press(targetId: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: ',',
    code: 'Comma',
    metaKey: true,
    bubbles: true,
    cancelable: true,
    ...init
  })
  document.getElementById(targetId)?.dispatchEvent(event)
  return event
}

describe('useResearchSettingsShortcut', () => {
  it('opens Settings on ⌘, from a page and from the chat composer', () => {
    renderHook(() => useResearchSettingsShortcut(true))
    expect(press('composer').defaultPrevented).toBe(true)
    expect(openSettings).toHaveBeenCalledTimes(1)
  })

  it('does nothing in the Code layout', () => {
    renderHook(() => useResearchSettingsShortcut(false))
    press('composer')
    expect(openSettings).not.toHaveBeenCalled()
  })

  it('leaves the key to terminals, open dialogs and the Settings page itself', () => {
    renderHook(() => useResearchSettingsShortcut(true))
    press('term')
    store.activeModal = 'new-workspace-composer'
    press('composer')
    store.activeModal = 'none'
    store.activeView = 'settings'
    press('composer')
    expect(openSettings).not.toHaveBeenCalled()
  })

  it('ignores other chords on the same key and follows a rebinding', () => {
    renderHook(() => useResearchSettingsShortcut(true))
    press('composer', { shiftKey: true })
    expect(openSettings).not.toHaveBeenCalled()
    store.keybindings = { 'research.settings': ['Mod+Shift+Comma'] }
    press('composer', { shiftKey: true })
    expect(openSettings).toHaveBeenCalledTimes(1)
  })
})
