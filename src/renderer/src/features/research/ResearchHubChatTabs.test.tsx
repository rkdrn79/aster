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
    dismiss: vi.fn()
  })
  return { toast }
})
vi.mock('sonner', () => toasts)
vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ activeView: 'research-hub', keybindings: {} }) }
}))
vi.mock('@/lib/shortcut-platform', () => ({ getShortcutPlatform: () => 'darwin' }))
vi.mock('@/hooks/useShortcutLabel', () => ({ useOptionalShortcutLabel: () => '⌘T' }))
vi.mock('./research-hub-chat-tab-state', async (importOriginal) => ({
  ...(await importOriginal<typeof TabStateModule>()),
  useResearchHubChatTabState: ({ id }: { id: string }) => live.states[id] ?? null
}))
// Why: the picker needs the agent catalog; the strip only needs its face to start the default agent.
vi.mock('./ResearchAgentPicker', () => ({
  ResearchAgentPicker: ({
    faceRef,
    onPick,
    children,
    shortcut
  }: {
    faceRef: React.Ref<HTMLButtonElement>
    onPick: (agent: string) => void
    children: React.ReactNode
    shortcut: string
  }) => (
    <button type="button" ref={faceRef} title={shortcut} onClick={() => onPick('claude')}>
      {children}
    </button>
  )
}))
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

function renderStrip(
  shown: string | undefined,
  options: { renamingId?: string | null; sessions?: ResearchChatSessionTab[] } = {}
): Handlers & { rerender: (next: string | undefined) => void } {
  const handlers: Handlers = {
    onShow: vi.fn(),
    onLaunch: vi.fn(),
    onRename: vi.fn(),
    onRenamingChange: vi.fn()
  }
  const strip = (next: string | undefined) => (
    <ResearchHubChatTabs
      scope={SCOPE}
      sessions={options.sessions ?? SESSIONS}
      shownSessionId={next}
      modelLabel="opus"
      renamingId={options.renamingId ?? null}
      launching={false}
      onRenamingChange={handlers.onRenamingChange}
      onRename={handlers.onRename}
      onShow={handlers.onShow}
      onLaunch={handlers.onLaunch}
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
  live.states = {}
  live.layout = { compact: false, fadeStart: false, fadeEnd: false, hidden: 0 }
  installAppKeyboardRouter(window)
})
afterEach(cleanup)

describe('the hub chat tabs', () => {
  it('shows the open chats in order as tabs, with the shown one selected', () => {
    renderStrip('b')
    const list = screen.getByRole('tablist', { name: 'Open chats' })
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

  it('closes a tab with its ×, showing the next one, and keeps the chat itself', () => {
    const { onShow } = renderStrip('b')
    fireEvent.click(screen.getByRole('button', { name: 'Close Draft the method' }))
    expect(researchHubChatTabList(SCOPE)).toEqual(['a', 'c'])
    expect(onShow).toHaveBeenCalledWith('c')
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
    const more = screen.getByRole('button', { name: 'All open chats (2 more)' })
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
    expect(screen.getByRole('button', { name: 'All open chats (2 more)' })).toBeTruthy()
  })

  it('hides "more" when every tab fits', () => {
    renderStrip('a')
    expect(screen.queryByRole('button', { name: /more\)$/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'New chat' }).getAttribute('title')).toBe('⌘T')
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
