// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { TuiAgent } from '../../../../shared/tui-agent'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import type * as TabStateModule from './research-hub-chat-tab-state'
import type { ResearchHubChatTabState } from './research-hub-chat-tab-state'
import type { ResearchHubTabStripLayout } from './use-research-hub-chat-tab-strip'

const live = vi.hoisted(() => {
  const holder: {
    states: Record<string, ResearchHubChatTabState>
    layout: ResearchHubTabStripLayout
  } = {
    states: {},
    layout: { compact: false, fadeStart: false, fadeEnd: false, hidden: 0 }
  }
  return holder
})
type ToastOptions = { id: string; action: { label: string; onClick: () => void } }
const toasts = vi.hoisted(() => {
  const toast = Object.assign(vi.fn<(message: string, options: ToastOptions) => void>(), {
    dismiss: vi.fn(),
    error: vi.fn()
  })
  return { toast }
})
vi.mock('sonner', () => toasts)
type HostTerminal = { id: string; title: string }
type HostState = { tabs: unknown[]; terminals: HostTerminal[]; shownTerminal: string | null }
const host = vi.hoisted(() => {
  const state: HostState = { tabs: [], terminals: [], shownTerminal: null }
  return Object.assign(state, {
    closeChat: vi.fn<(tab: { entityId: string }) => Promise<boolean>>(),
    closeTerminal: vi.fn<(tabId: string) => boolean>(),
    openTerminal: vi.fn(),
    showTerminal: vi.fn()
  })
})
vi.mock('@/store', () => {
  const state = () => ({
    activeView: 'research-hub',
    keybindings: {},
    unifiedTabsByWorktree: { 'wt-1': host.tabs },
    tabsByWorktree: { 'wt-1': host.terminals }
  })
  return {
    useAppStore: Object.assign(
      (selector: (value: ReturnType<typeof state>) => unknown) => selector(state()),
      { getState: state, subscribe: () => () => undefined }
    )
  }
})
vi.mock('@/lib/shortcut-platform', () => ({ getShortcutPlatform: () => 'darwin' }))
vi.mock('@/hooks/useShortcutLabel', () => ({ useOptionalShortcutLabel: () => '⌘T' }))
vi.mock('./research-hub-chat-tab-state', async (importOriginal) => ({
  ...(await importOriginal<typeof TabStateModule>()),
  useResearchHubChatTabState: ({ id }: { id: string }) => live.states[id] ?? null
}))
// Why: closing on the host and settling 1.4.1 projects go through the runtime; here they answer.
vi.mock('./research-window-tab-actions', () => ({ closeResearchChatTab: host.closeChat }))
vi.mock('./research-hub-chat-reconcile', () => ({ reconcileResearchHubChats: vi.fn() }))
// Why: the 1.4.3 terminal adoption reads the project from the store; its own test covers it.
vi.mock('./research-hub-terminal-adoption', () => ({
  useResearchHubTerminalAdoptionOnce: () => undefined
}))
vi.mock('@/lib/activate-ai-vault-structured-session', () => ({
  revealStructuredSession: vi.fn(async () => 'revealed')
}))
vi.mock('@/runtime/local-structured-session-tabs-sync/inventory-refresh', () => ({
  refreshLocalStructuredSessionWorktreeTabs: vi.fn(async () => null)
}))
vi.mock('@/runtime/structured-agent-session-tab-retirement', () => ({
  structuredAgentSessionRetirementSettled: async () => undefined
}))
vi.mock('./research-watch-owner-client', () => ({
  researchChatWaitingCount: async () => ({ jobs: 0, runs: 0 })
}))
vi.mock('./research-terminal-launch', () => ({
  researchTerminalLabel: (tab: { title: string }) => tab.title
}))
vi.mock('./research-hub-terminal-tabs', () => ({
  openResearchHubTerminal: host.openTerminal,
  closeResearchHubTerminal: (_scope: unknown, tabId: string, onClosed: () => void) => {
    if (host.closeTerminal(tabId)) {
      onClosed()
    }
  },
  showResearchHubTerminal: host.showTerminal,
  useResearchHubShownTerminalId: () => host.shownTerminal
}))
// Why: the menu needs the agent catalog (its own test covers it); here ⌘T only has to reach it.
vi.mock('./ResearchHubNewMenu', async () => {
  const React = await import('react')
  return {
    ResearchHubNewMenu: ({
      handleRef,
      onLaunch,
      onTerminal
    }: {
      handleRef: React.Ref<{ startDefault: () => void }>
      onLaunch: (agent: string) => void
      onTerminal: () => void
    }) => {
      React.useImperativeHandle(handleRef, () => ({ startDefault: () => onLaunch('claude') }))
      return (
        <button type="button" title="New tab" onClick={onTerminal}>
          New tab
        </button>
      )
    }
  }
})
// Why: happy-dom lays nothing out, so the strip's measured layout is set by each test.
vi.mock('./use-research-hub-chat-tab-strip', async () => {
  const React = await import('react')
  return {
    researchHubTabStripMask: () => undefined,
    useResearchHubTabStrip: () => ({
      rootRef: React.useRef(null),
      scrollerRef: React.useRef(null),
      layout: live.layout
    })
  }
})

import { installAppKeyboardRouter } from '@/lib/app-keyboard-router'
import {
  researchHubChatTabList,
  researchHubClosedChatTabs,
  useResearchHubChatTabList,
  useResearchHubChatTabs
} from './research-hub-chat-tabs'
import { ResearchHubChatTabs } from './ResearchHubChatTabs'

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }

function session(entityId: string, label: string): ResearchChatSessionTab {
  return {
    id: `structured-agent-session-${entityId}`,
    entityId,
    groupId: 'group-1',
    worktreeId: 'wt-1',
    contentType: 'agent-session',
    agentSessionAgent: 'claude',
    label,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0
  }
}

const SESSIONS = [
  session('a', 'Plan the ablations'),
  session('b', 'Draft the method'),
  session('c', 'Check the seeds')
]

type Handlers = {
  onShow: Mock<(sessionId: string | null) => void>
  onLaunch: Mock<(agent: TuiAgent) => void>
  onRename: Mock<(tab: ResearchChatSessionTab, title: string) => void>
  onRenamingChange: Mock<(sessionId: string | null) => void>
}

/** The hub as the page draws it: the strip is the saved one, chats and terminals that are there. */
function Strip(props: {
  shown: string | undefined
  renamingId: string | null
  sessions: ResearchChatSessionTab[]
  listed?: ReadonlySet<string>
  handlers: Handlers
}): React.JSX.Element {
  const stored = useResearchHubChatTabList(SCOPE) ?? []
  const there = new Set([
    ...props.sessions.map((entry) => entry.entityId),
    ...host.terminals.map((terminal) => `terminal:${terminal.id}`)
  ])
  return (
    <ResearchHubChatTabs
      scope={SCOPE}
      sessions={props.sessions}
      hub={{
        strip: stored.filter((entry) => there.has(entry)),
        listed: props.listed ?? new Set(props.sessions.map((entry) => entry.entityId)),
        reconciled: true
      }}
      shownSessionId={props.shown}
      modelLabel="opus"
      renamingId={props.renamingId}
      launching={false}
      onRenamingChange={props.handlers.onRenamingChange}
      onRename={props.handlers.onRename}
      onShow={props.handlers.onShow}
      onLaunch={props.handlers.onLaunch}
    />
  )
}

function renderStrip(
  shown: string | undefined,
  options: {
    renamingId?: string | null
    sessions?: ResearchChatSessionTab[]
    listed?: ReadonlySet<string>
  } = {}
): Handlers & { rerender: (next: string | undefined) => void } {
  const handlers: Handlers = {
    onShow: vi.fn(),
    onLaunch: vi.fn(),
    onRename: vi.fn(),
    onRenamingChange: vi.fn()
  }
  const sessions = options.sessions ?? SESSIONS
  host.tabs = sessions
  const strip = (next: string | undefined) => (
    <Strip
      shown={next}
      renamingId={options.renamingId ?? null}
      sessions={sessions}
      listed={options.listed}
      handlers={handlers}
    />
  )
  const { rerender } = render(strip(shown))
  return { ...handlers, rerender: (next) => rerender(strip(next)) }
}

const tab = (name: RegExp) => screen.getByRole('tab', { name })
const frame = () =>
  act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))

beforeEach(() => {
  localStorage.clear()
  useResearchHubChatTabs.setState({ tabs: { '["local","wt-1"]': ['a', 'b', 'c'] }, closed: {} })
  toasts.toast.mockClear()
  toasts.toast.dismiss.mockClear()
  toasts.toast.error.mockClear()
  live.states = {}
  live.layout = { compact: false, fadeStart: false, fadeEnd: false, hidden: 0 }
  host.terminals = []
  host.shownTerminal = null
  host.closeChat.mockReset()
  host.closeChat.mockResolvedValue(true)
  host.closeTerminal.mockReset()
  host.closeTerminal.mockReturnValue(true)
  host.openTerminal.mockReset()
  host.showTerminal.mockReset()
  installAppKeyboardRouter(window)
})
afterEach(cleanup)

describe('the hub chat tabs', () => {
  it('shows the open chats in order as tabs, with the shown one selected', () => {
    renderStrip('b')
    const list = screen.getByRole('tablist', { name: 'Open tabs' })
    const tabs = within(list).getAllByRole('tab')
    expect(tabs.map((entry) => entry.textContent)).toEqual([
      'Plan the ablations',
      'Draft the method',
      'Check the seeds'
    ])
    expect(tabs.map((entry) => entry.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false'
    ])
    expect(tabs.map((entry) => entry.tabIndex)).toEqual([-1, 0, -1])
    expect(tabs[1].getAttribute('title')).toBe('Draft the method · Claude with opus')
    expect(tabs[0].getAttribute('title')).toBe('Plan the ablations · Claude')
  })

  it('drops the tab of a deleted chat', () => {
    renderStrip('a', { sessions: SESSIONS.filter((entry) => entry.entityId !== 'b') })
    expect(screen.getAllByRole('tab')).toHaveLength(2)
  })

  it('shows a chat on click and never re-shows the one already shown', () => {
    const { onShow } = renderStrip('a')
    fireEvent.click(tab(/^Check the seeds/))
    fireEvent.click(tab(/^Plan the ablations/))
    expect(onShow.mock.calls).toEqual([['c']])
  })

  it('closes the chat with its ×, on its host too, and shows the next one', () => {
    const { onShow } = renderStrip('b')
    const close = screen.getByRole('button', { name: 'Close Draft the method' })
    expect(close.getAttribute('title')).toBe(
      'Close the chat. Open it again from Closed in the sidebar.'
    )
    fireEvent.click(close)
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'c'])
    expect(onShow).toHaveBeenCalledWith('c')
    expect(host.closeChat).toHaveBeenCalledWith(SESSIONS[1])
    // Closed keeps what the chat was called, as no tab is left to read it from.
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([
      expect.objectContaining({
        sessionId: 'b',
        index: 1,
        name: 'Draft the method',
        agent: 'claude'
      })
    ])
  })

  it('only takes a chat the sidebar does not list off the strip, as it goes on elsewhere', () => {
    renderStrip('a', { listed: new Set(['a', 'c']) })
    const close = screen.getByRole('button', { name: 'Close Draft the method' })
    expect(close.getAttribute('title')).toBe('Close the tab')
    fireEvent.click(close)
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'c'])
    expect(host.closeChat).not.toHaveBeenCalled()
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([
      expect.objectContaining({ sessionId: 'b', hidden: true })
    ])
  })

  it('says so and keeps the chat open when its host could not close it', async () => {
    host.closeChat.mockResolvedValue(false)
    renderStrip('a')
    fireEvent.click(screen.getByRole('button', { name: 'Close Check the seeds' }))
    await vi.waitFor(() => expect(researchHubClosedChatTabs(SCOPE)).toEqual([]))
    expect(toasts.toast.error).toHaveBeenCalledWith('Could not close “Check the seeds”.')
  })

  it('closes a tab on middle click without changing the shown chat', () => {
    const { onShow } = renderStrip('a')
    const target = tab(/^Check the seeds/).closest('[data-research-hub-chat-tab]')!
    fireEvent.mouseDown(target, { button: 1 })
    fireEvent(target, new MouseEvent('auxclick', { bubbles: true, button: 1 }))
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b'])
    expect(onShow).not.toHaveBeenCalled()
  })

  it('shows no chat once the last tab closes', () => {
    useResearchHubChatTabs.setState({ tabs: { '["local","wt-1"]': ['a'] } })
    const { onShow } = renderStrip('a')
    fireEvent.click(screen.getByRole('button', { name: 'Close Plan the ablations' }))
    expect(onShow).toHaveBeenCalledWith(null)
    expect(researchHubChatTabList(SCOPE)).toEqual([])
  })

  it('wears a dot while a chat works, needs the person or failed, and says so', () => {
    live.states = {
      'structured-agent-session-a': 'working',
      'structured-agent-session-c': 'needs-you'
    }
    renderStrip('b')
    expect(
      tab(/^Plan the ablations/).querySelector('[data-research-hub-chat-tab-dot="working"]')
    ).not.toBeNull()
    expect(tab(/^Plan the ablations/).getAttribute('aria-label')).toBe(
      'Plan the ablations, Claude, Working'
    )
    expect(tab(/^Check the seeds/).getAttribute('aria-label')).toBe(
      'Check the seeds, Claude, Needs you'
    )
  })

  it('renames on a double click on the title', () => {
    const { onRenamingChange } = renderStrip('a')
    fireEvent.doubleClick(tab(/^Draft the method/))
    expect(onRenamingChange).toHaveBeenCalledWith('b')
  })

  it('saves a new title with Enter', () => {
    const { onRename } = renderStrip('a', { renamingId: 'b' })
    const field = screen.getByRole('textbox', { name: 'Rename chat' })
    fireEvent.change(field, { target: { value: 'Draft the method, v2' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(onRename).toHaveBeenCalledWith(SESSIONS[1], 'Draft the method, v2')
  })

  it('reorders a tab by dragging it before another', () => {
    renderStrip('a')
    const store: Record<string, string> = {}
    const dataTransfer = {
      effectAllowed: 'none',
      dropEffect: 'none',
      setData: (type: string, value: string) => {
        store[type] = value
      },
      get types() {
        return Object.keys(store)
      }
    }
    const dragged = tab(/^Check the seeds/).closest('[data-research-hub-chat-tab]')!
    const target = tab(/^Plan the ablations/).closest('[data-research-hub-chat-tab]')!
    fireEvent.dragStart(dragged, { dataTransfer })
    expect(dataTransfer.types).toContain('application/x-aster-conversation')
    fireEvent.dragOver(target, { dataTransfer, clientX: -1 })
    expect(target.querySelector('[data-research-hub-chat-tab-drop="before"]')).not.toBeNull()
    fireEvent.drop(target, { dataTransfer })
    expect(researchHubChatTabList(SCOPE)).toEqual(['c', 'a', 'b'])
  })
})

describe('the hub chat tabs from the keyboard', () => {
  it('moves along the tabs with the arrows, Home and End, and wraps', async () => {
    renderStrip('a')
    tab(/^Plan the ablations/).focus()
    fireEvent.keyDown(tab(/^Plan the ablations/), { key: 'ArrowRight' })
    await frame()
    expect(document.activeElement).toBe(tab(/^Draft the method/))
    fireEvent.keyDown(document.activeElement!, { key: 'End' })
    await frame()
    expect(document.activeElement).toBe(tab(/^Check the seeds/))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    await frame()
    expect(document.activeElement).toBe(tab(/^Plan the ablations/))
  })

  it('closes the focused tab with Delete and renames it with F2', () => {
    const { onRenamingChange } = renderStrip('a')
    fireEvent.keyDown(tab(/^Draft the method/), { key: 'F2' })
    expect(onRenamingChange).toHaveBeenCalledWith('b')
    fireEvent.keyDown(tab(/^Draft the method/), { key: 'Delete' })
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'c'])
  })

  it('cycles with ⌃Tab and ⌃⇧Tab, closes the shown chat with ⌘W and starts one with ⌘T', () => {
    const { onShow, onLaunch, rerender } = renderStrip('a')
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', ctrlKey: true, cancelable: true })
      )
    })
    expect(onShow).toHaveBeenLastCalledWith('b')
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Tab',
          code: 'Tab',
          ctrlKey: true,
          shiftKey: true,
          cancelable: true
        })
      )
    })
    expect(onShow).toHaveBeenLastCalledWith('c')
    rerender('c')
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', metaKey: true, cancelable: true })
      )
    })
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b'])
    expect(onShow).toHaveBeenLastCalledWith('b')
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 't', code: 'KeyT', metaKey: true, cancelable: true })
      )
    })
    expect(onLaunch).toHaveBeenCalledWith('claude')
  })
})

describe('the hub chat tabs when they do not fit', () => {
  it('offers "N more" listing every open chat, and shows the one picked', () => {
    live.layout = { compact: false, fadeStart: false, fadeEnd: true, hidden: 2 }
    const { onShow } = renderStrip('a')
    const more = screen.getByRole('button', { name: 'All open tabs (2 more)' })
    expect(more.textContent).toBe('2 more')
    fireEvent.pointerDown(more, { button: 0, ctrlKey: false })
    const menu = screen.getByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
    ).toEqual(['Plan the ablations', 'Draft the method', 'Check the seeds'])
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Check the seeds/ }))
    expect(onShow).toHaveBeenCalledWith('c')
  })

  it('shows only the shown chat in a narrow header, the rest behind "more"', () => {
    live.layout = { compact: true, fadeStart: false, fadeEnd: false, hidden: 0 }
    renderStrip('b')
    expect(screen.getAllByRole('tab').map((entry) => entry.textContent)).toEqual([
      'Draft the method'
    ])
    expect(screen.getByRole('button', { name: 'All open tabs (2 more)' })).toBeTruthy()
  })

  it('hides "more" when every tab fits', () => {
    renderStrip('a')
    expect(screen.queryByRole('button', { name: /more\)$/ })).toBeNull()
  })
})

/** The close toast waits a moment for the host's word on what the chat waits on, so it is async. */
async function lastToast(): Promise<{ message: string; options: ToastOptions }> {
  await vi.waitFor(() => expect(toasts.toast).toHaveBeenCalled())
  const call = toasts.toast.mock.calls.at(-1)
  if (!call) {
    throw new Error('no toast was shown')
  }
  return { message: call[0], options: call[1] }
}

describe('taking a closed tab back', () => {
  it('says which tab closed, and Undo puts it back where it was and shows it again', async () => {
    const { onShow } = renderStrip('b')
    fireEvent.click(screen.getByRole('button', { name: 'Close Draft the method' }))
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'c'])
    const { message, options } = await lastToast()
    expect(message).toBe('Closed “Draft the method”')
    expect(options.action.label).toBe('Undo')
    act(() => options.action.onClick())
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b', 'c'])
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([])
    expect(onShow).toHaveBeenLastCalledWith('b')
    // A chat asked for again replaces a terminal on screen.
    expect(host.showTerminal).toHaveBeenLastCalledWith(SCOPE, null)
  })

  it('leaves the shown chat alone when Undo restores a tab that was in the background', async () => {
    const { onShow } = renderStrip('a')
    fireEvent.keyDown(tab(/^Check the seeds/), { key: 'Delete' })
    const { options } = await lastToast()
    act(() => options.action.onClick())
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b', 'c'])
    expect(onShow).not.toHaveBeenCalled()
  })

  it('reopens the last closed tab with ⌘⇧T and shows it, newest first', () => {
    const { onShow, rerender } = renderStrip('a')
    fireEvent.keyDown(tab(/^Draft the method/), { key: 'Delete' })
    rerender('a')
    fireEvent.keyDown(tab(/^Check the seeds/), { key: 'Delete' })
    rerender('a')
    const reopen = () =>
      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'T',
            code: 'KeyT',
            metaKey: true,
            shiftKey: true,
            cancelable: true
          })
        )
      })
    reopen()
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'c'])
    expect(onShow).toHaveBeenLastCalledWith('c')
    expect(toasts.toast.dismiss).toHaveBeenCalledWith('research-hub-chat-tab-closed')
    rerender('c')
    reopen()
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'b', 'c'])
    expect(onShow).toHaveBeenLastCalledWith('b')
    rerender('b')
    reopen()
    expect(onShow).toHaveBeenCalledTimes(2)
  })
})

describe('a terminal as a hub tab', () => {
  beforeEach(() => {
    host.terminals = [{ id: 'term-1', title: 'zsh' }]
    useResearchHubChatTabs.setState({
      tabs: { '["local","wt-1"]': ['a', 'terminal:term-1', 'b'] },
      closed: {}
    })
  })

  it('sits in the strip with the chats, named by the terminal, and shows in the main area', () => {
    const { onShow } = renderStrip('a')
    expect(screen.getAllByRole('tab').map((entry) => entry.textContent)).toEqual([
      'Plan the ablations',
      'zsh',
      'Draft the method'
    ])
    expect(tab(/^zsh/).getAttribute('title')).toBe('zsh · Terminal')
    fireEvent.click(tab(/^zsh/))
    expect(host.showTerminal).toHaveBeenCalledWith(SCOPE, 'term-1')
    expect(onShow).not.toHaveBeenCalled()
  })

  it('is the selected tab while it is shown, and a chat tab shows the chat again', () => {
    host.shownTerminal = 'term-1'
    const { onShow } = renderStrip('a')
    expect(tab(/^zsh/).getAttribute('aria-selected')).toBe('true')
    expect(tab(/^Plan the ablations/).getAttribute('aria-selected')).toBe('false')
    fireEvent.click(tab(/^Plan the ablations/))
    expect(host.showTerminal).toHaveBeenLastCalledWith(SCOPE, null)
    expect(onShow).toHaveBeenCalledWith('a')
  })

  it('closes the terminal everywhere with its ×, through the running-process guard', () => {
    host.shownTerminal = 'term-1'
    const { onShow } = renderStrip('a')
    const close = screen.getByRole('button', { name: 'Close zsh' })
    expect(close.getAttribute('title')).toBe('Close the terminal')
    fireEvent.click(close)
    expect(host.closeTerminal).toHaveBeenCalledWith('term-1')
    // The next tab to the right shows; nothing went to Closed, as a terminal cannot come back.
    expect(onShow).toHaveBeenCalledWith('b')
    expect(researchHubClosedChatTabs(SCOPE)).toEqual([])
    expect(toasts.toast).not.toHaveBeenCalled()
  })

  it('stays when the person keeps a running terminal open', () => {
    host.closeTerminal.mockReturnValue(false)
    host.shownTerminal = 'term-1'
    const { onShow } = renderStrip('a')
    fireEvent.click(screen.getByRole('button', { name: 'Close zsh' }))
    expect(onShow).not.toHaveBeenCalled()
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'terminal:term-1', 'b'])
  })

  it('wears the dot of the agent running in it, as the old Terminal list did', () => {
    live.states = { 'term-1': 'needs-you' }
    renderStrip('a')
    expect(tab(/^zsh/).querySelector('[data-research-hub-chat-tab-dot="needs-you"]')).not.toBeNull()
    expect(tab(/^zsh/).getAttribute('aria-label')).toBe('zsh, Terminal, Needs you')
  })

  it('drops out when the terminal was closed elsewhere', () => {
    host.terminals = []
    renderStrip('a')
    expect(screen.getAllByRole('tab').map((entry) => entry.textContent)).toEqual([
      'Plan the ablations',
      'Draft the method'
    ])
  })

  it('is one stop of ⌃Tab, and "+" → Terminal opens one beside the shown tab', () => {
    renderStrip('a')
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', ctrlKey: true, cancelable: true })
      )
    })
    expect(host.showTerminal).toHaveBeenLastCalledWith(SCOPE, 'term-1')
    fireEvent.click(screen.getByRole('button', { name: 'New tab' }))
    expect(host.openTerminal).toHaveBeenCalledWith(SCOPE, 'a')
  })
})

describe('terminal tabs after a restart', () => {
  it('brings back the ones still alive in order, drops the rest quietly, and forgets them', () => {
    host.terminals = [
      { id: 'term-2', title: 'logs' },
      { id: 'term-1', title: 'zsh' }
    ]
    useResearchHubChatTabs.setState({
      tabs: {
        '["local","wt-1"]': ['terminal:term-1', 'a', 'terminal:gone', 'b', 'terminal:term-2']
      },
      closed: {}
    })
    renderStrip('a')
    expect(screen.getAllByRole('tab').map((entry) => entry.textContent)).toEqual([
      'zsh',
      'Plan the ablations',
      'Draft the method',
      'logs'
    ])
    expect(toasts.toast).not.toHaveBeenCalled()
    expect(toasts.toast.error).not.toHaveBeenCalled()
    // The next change to the strip saves it as drawn, without the terminal that is gone.
    fireEvent.click(screen.getByRole('button', { name: 'Close Draft the method' }))
    expect(researchHubChatTabList(SCOPE)).toEqual(['terminal:term-1', 'a', 'terminal:term-2'])
  })
})
