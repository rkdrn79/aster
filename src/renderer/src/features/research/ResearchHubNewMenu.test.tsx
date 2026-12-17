// @vitest-environment happy-dom
import { createRef } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NewTabAgentMenuModel } from '@/components/tab-bar/use-new-tab-agent-menu-rows'
import { i18n } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'

// The hub's "+": the agents first (the default marked, with ⌘T), then Terminal, all from the
// keyboard; a server that is not connected says so.

const mocks = vi.hoisted(() => {
  const holder: { model: NewTabAgentMenuModel; offline: boolean } = {
    model: { state: 'loading', placeholderCount: 1 },
    offline: false
  }
  return holder
})
vi.mock('@/components/tab-bar/use-new-tab-agent-menu-rows', () => ({
  useNewTabAgentMenuRows: () => mocks.model
}))
vi.mock('@/hooks/useAgentDetectionTarget', () => ({
  useAgentDetectionTargetForWorktree: () => ({ kind: 'local' })
}))
vi.mock('@/hooks/useShortcutLabel', () => ({ useOptionalShortcutLabel: () => '⌘T' }))
vi.mock('@/store', () => {
  const state = { openSettingsPage: vi.fn(), openSettingsTarget: vi.fn() }
  return {
    useAppStore: Object.assign((selector: (s: typeof state) => unknown) => selector(state), {
      getState: () => state
    })
  }
})
vi.mock('@/lib/agent-catalog', () => ({
  getAgentCatalog: () => [
    { id: 'claude', label: 'Claude' },
    { id: 'codex', label: 'Codex' },
    { id: 'opencode', label: 'OpenCode' },
    { id: 'gemini', label: 'Gemini' }
  ],
  AgentIcon: ({ agent }: { agent: string }) => <span data-agent-mark={agent} />
}))
vi.mock('./use-figures-host-offline', () => ({ useFiguresHostOffline: () => mocks.offline }))

import { ResearchHubNewMenu, type ResearchHubNewMenuHandle } from './ResearchHubNewMenu'
import { ResearchAgentPicker } from './ResearchAgentPicker'

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }

function settle(): void {
  mocks.model = {
    state: 'settled',
    rows: [
      { kind: 'chat', agent: 'claude' },
      { kind: 'chat', agent: 'codex' },
      { kind: 'chat', agent: 'opencode' },
      { kind: 'chat-unavailable', agent: 'gemini', reason: 'not-installed' },
      { kind: 'cli', agent: 'gemini' }
    ],
    detection: {
      detectedIds: ['claude', 'codex', 'opencode'],
      isLoading: false,
      detectionFailed: false,
      isRefreshing: false,
      needsServerUpdate: false,
      refresh: async () => []
    }
  }
}

function renderMenu(launching = false) {
  const onLaunch = vi.fn()
  const onTerminal = vi.fn()
  const handle = createRef<ResearchHubNewMenuHandle>()
  render(
    <ResearchHubNewMenu
      scope={SCOPE}
      launching={launching}
      handleRef={handle}
      onLaunch={onLaunch}
      onTerminal={onTerminal}
    />
  )
  // ⌘T, as the hub's tab keys ask it.
  const startDefault = () => act(() => handle.current?.startDefault())
  return { onLaunch, onTerminal, startDefault }
}

const trigger = () => screen.getByRole('button', { name: /^(New tab|새 탭)$/ })
function openByPointer(): HTMLElement {
  fireEvent.pointerDown(trigger(), { button: 0, ctrlKey: false })
  return screen.getByRole('menu')
}
const rows = (menu: HTMLElement) =>
  within(menu)
    .getAllByRole('menuitem')
    .map((item) => item.textContent)

beforeEach(async () => {
  await i18n.changeLanguage('en')
  mocks.offline = false
  settle()
})
afterEach(cleanup)

describe('the hub\'s "+" menu', () => {
  it('lists the agents first, the default marked with ⌘T, then Terminal', () => {
    renderMenu()
    const menu = openByPointer()
    expect(rows(menu)).toEqual([
      'ClaudeDefault⌘T',
      'Codex',
      'OpenCode',
      'GeminiNot installed',
      'Terminal'
    ])
    expect(
      menu.querySelector('[data-default="true"]')?.getAttribute('data-research-agent-row')
    ).toBe('claude')
    expect(
      [...menu.querySelectorAll('[data-agent-mark]')].map((mark) =>
        mark.getAttribute('data-agent-mark')
      )
    ).toEqual(['claude', 'codex', 'opencode', 'gemini'])
    // An agent that cannot chat here says why and cannot be picked.
    expect(
      within(menu)
        .getByRole('menuitem', { name: /Gemini/ })
        .getAttribute('aria-disabled')
    ).toBe('true')
  })

  it('starts the picked agent, or opens a terminal', () => {
    const { onLaunch, onTerminal } = renderMenu()
    fireEvent.click(within(openByPointer()).getByRole('menuitem', { name: /Codex/ }))
    expect(onLaunch).toHaveBeenCalledWith('codex')
    fireEvent.click(within(openByPointer()).getByRole('menuitem', { name: 'Terminal' }))
    expect(onTerminal).toHaveBeenCalledTimes(1)
  })

  it('works from the keyboard: Enter opens it, arrows move, Enter picks, Esc closes', async () => {
    const { onLaunch } = renderMenu()
    trigger().focus()
    fireEvent.keyDown(trigger(), { key: 'Enter' })
    const menu = await screen.findByRole('menu')
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('ClaudeDefault⌘T'))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('Codex'))
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
    await vi.waitFor(() => expect(onLaunch).toHaveBeenCalledWith('codex'))
    expect(menu.isConnected).toBe(false)
    fireEvent.keyDown(trigger(), { key: 'Enter' })
    await screen.findByRole('menu')
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await vi.waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })

  it('starts the default agent on ⌘T without the menu', () => {
    const { onLaunch, startDefault } = renderMenu()
    startDefault()
    expect(onLaunch).toHaveBeenCalledWith('claude')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('opens the menu on ⌘T while no agent can chat yet', () => {
    mocks.model = { state: 'loading', placeholderCount: 2 }
    const { onLaunch, startDefault } = renderMenu()
    startDefault()
    expect(onLaunch).not.toHaveBeenCalled()
    expect(rows(screen.getByRole('menu'))).toEqual(['Looking for agents…', 'Terminal'])
  })

  it('says a server is not connected and offers nothing it cannot open', () => {
    mocks.offline = true
    const { onLaunch, startDefault } = renderMenu()
    startDefault()
    expect(onLaunch).not.toHaveBeenCalled()
    const menu = screen.getByRole('menu')
    expect(rows(menu)[0]).toBe('Server not connected')
    for (const item of within(menu).getAllByRole('menuitem')) {
      expect(item.getAttribute('aria-disabled')).toBe('true')
    }
  })

  it("agrees with the empty chat's ▾ chooser: same agents, order and marks", () => {
    render(
      <ResearchAgentPicker workspaceId="wt-1" label="Start a chat with" onPick={vi.fn()}>
        Start
      </ResearchAgentPicker>
    )
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Choose another agent' }), {
      button: 0,
      ctrlKey: false
    })
    expect(rows(screen.getByRole('menu'))).toEqual([
      'ClaudeDefault',
      'Codex',
      'OpenCode',
      'GeminiNot installed',
      'Agent settings…'
    ])
  })

  it('reads in Korean, brands and Terminal left as they are', async () => {
    i18n.addResourceBundle('ko', 'translation', ko, true, true)
    await act(() => i18n.changeLanguage('ko'))
    renderMenu()
    expect(trigger().getAttribute('title')).toBe('새 탭')
    const menu = openByPointer()
    expect(within(menu).getByText('새 대화')).toBeTruthy()
    expect(rows(menu)).toEqual([
      'Claude기본⌘T',
      'Codex',
      'OpenCode',
      'Gemini설치되지 않음',
      'Terminal'
    ])
  })
})
