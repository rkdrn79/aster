// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const store = vi.hoisted(() => {
  const holder: { state: Record<string, unknown> } = {
    state: { activeView: 'research-hub', keybindings: {} }
  }
  return holder
})
vi.mock('@/store', () => ({ useAppStore: { getState: () => store.state } }))
vi.mock('@/lib/shortcut-platform', () => ({ getShortcutPlatform: () => 'darwin' }))

import { foregroundOwnsShortcut } from '@/lib/foreground-shortcut-owner'
import { installAppKeyboardRouter } from '@/lib/app-keyboard-router'
import {
  researchHubKeyFocus,
  researchHubTabCommand,
  useResearchHubChatTabKeys,
  type ResearchHubTabCommand
} from './use-research-hub-chat-tab-keys'

function key(init: KeyboardEventInit & { code?: string }): KeyboardEvent {
  return new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
}
const ctrlTab = (shiftKey = false) => key({ key: 'Tab', code: 'Tab', ctrlKey: true, shiftKey })
const cmdW = () => key({ key: 'w', code: 'KeyW', metaKey: true })
const cmdT = () => key({ key: 't', code: 'KeyT', metaKey: true })
const cmdN = () => key({ key: 'n', code: 'KeyN', metaKey: true })

beforeEach(() => {
  store.state = { activeView: 'research-hub', keybindings: {} }
  document.body.innerHTML = ''
})
afterEach(cleanup)

describe('which tab command a key asks of the hub', () => {
  const command = (event: KeyboardEvent, focus: Parameters<typeof researchHubTabCommand>[3]) =>
    researchHubTabCommand(event, 'darwin', {}, focus)

  it('cycles with ⌃Tab and back with ⌃⇧Tab, from the chat, a panel or the sidebar', () => {
    for (const focus of ['chat', 'panel', 'elsewhere'] as const) {
      expect(command(ctrlTab(), focus)).toEqual({ kind: 'cycle', direction: 1 })
      expect(command(ctrlTab(true), focus)).toEqual({ kind: 'cycle', direction: -1 })
    }
  })

  it('closes the shown chat with ⌘W only from the chat, and holds it elsewhere', () => {
    expect(command(cmdW(), 'chat')).toEqual({ kind: 'close' })
    expect(command(cmdW(), 'panel')).toEqual({ kind: 'hold' })
    expect(command(cmdW(), 'elsewhere')).toEqual({ kind: 'hold' })
  })

  it('reopens the last closed tab with ⌘⇧T, which ⌘T does not match; a panel keeps it', () => {
    const cmdShiftT = key({ key: 'T', code: 'KeyT', metaKey: true, shiftKey: true })
    expect(command(cmdShiftT, 'chat')).toEqual({ kind: 'reopen' })
    // Why hold: the dock reopens its own last closed panel, and the Workbench must not act.
    expect(command(cmdShiftT, 'panel')).toEqual({ kind: 'hold' })
    expect(command(cmdShiftT, 'away')).toBeNull()
  })

  it('starts a chat with ⌘T and leaves ⌘N (new workspace) alone', () => {
    expect(command(cmdT(), 'chat')).toEqual({ kind: 'new' })
    expect(command(cmdT(), 'panel')).toEqual({ kind: 'new' })
    expect(command(cmdN(), 'chat')).toBeNull()
  })

  it('leaves keys to menus, dialogs and the floating terminal', () => {
    expect(command(ctrlTab(), 'away')).toBeNull()
    expect(command(cmdW(), 'away')).toBeNull()
  })

  it("follows the person's own bindings for the Workbench chords", () => {
    const rebound = { 'tab.close': ['Mod+Shift+W'], 'tab.newTerminal': [] }
    expect(researchHubTabCommand(cmdW(), 'darwin', rebound, 'chat')).toBeNull()
    expect(researchHubTabCommand(cmdT(), 'darwin', rebound, 'chat')).toBeNull()
    expect(
      researchHubTabCommand(
        key({ key: 'w', code: 'KeyW', metaKey: true, shiftKey: true }),
        'darwin',
        rebound,
        'chat'
      )
    ).toEqual({ kind: 'close' })
  })
})

describe('where the keyboard is', () => {
  it('tells the chat from a panel, a menu and the rest of the window', () => {
    document.body.innerHTML = `
      <section data-research-hub>
        <button id="tab">tab</button>
        <div data-research-panel-dock><textarea id="editor"></textarea></div>
        <div role="menu"><button id="item">item</button></div>
      </section>
      <div data-research-split-column="main" id="column"></div>
      <nav><button id="tree">tree</button></nav>`
    const at = (id: string) => researchHubKeyFocus(document.getElementById(id))
    expect(at('tab')).toBe('chat')
    expect(at('editor')).toBe('panel')
    expect(at('item')).toBe('away')
    expect(at('tree')).toBe('elsewhere')
    // The column that wraps the page takes the focus a click on empty space leaves behind.
    expect(at('column')).toBe('chat')
    expect(researchHubKeyFocus(document.body)).toBe('chat')
  })
})

function Keys({ run }: { run: (command: ResearchHubTabCommand) => void }): null {
  useResearchHubChatTabKeys(true, run)
  return null
}

describe('the hub key listener', () => {
  it('runs the command and keeps the Workbench behind it from acting', () => {
    installAppKeyboardRouter(window)
    const run = vi.fn()
    const { unmount } = render(<Keys run={run} />)
    const event = ctrlTab()
    expect(foregroundOwnsShortcut(event)).toBe(true)
    window.dispatchEvent(event)
    expect(run).toHaveBeenCalledWith({ kind: 'cycle', direction: 1 })
    expect(event.defaultPrevented).toBe(true)

    const held = key({ key: 'Tab', code: 'Tab', ctrlKey: true, repeat: true })
    window.dispatchEvent(held)
    expect(run).toHaveBeenCalledTimes(1)
    unmount()
    expect(foregroundOwnsShortcut(ctrlTab())).toBe(false)
  })

  it('owns nothing while another page is on screen', () => {
    installAppKeyboardRouter(window)
    const run = vi.fn()
    render(<Keys run={run} />)
    store.state = { activeView: 'terminal', keybindings: {} }
    const event = cmdW()
    expect(foregroundOwnsShortcut(event)).toBe(false)
    window.dispatchEvent(event)
    expect(run).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })
})
