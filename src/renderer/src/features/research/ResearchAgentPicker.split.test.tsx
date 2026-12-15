// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NewTabAgentMenuModel } from '@/components/tab-bar/use-new-tab-agent-menu-rows'

const model: { current: NewTabAgentMenuModel } = vi.hoisted(() => ({
  current: { state: 'loading', placeholderCount: 2 }
}))

vi.mock('@/components/tab-bar/use-new-tab-agent-menu-rows', () => ({
  useNewTabAgentMenuRows: () => model.current
}))
vi.mock('@/hooks/useAgentDetectionTarget', () => ({
  useAgentDetectionTargetForWorktree: () => ({ kind: 'local' })
}))
vi.mock('@/hooks/useShortcutLabel', () => ({ useOptionalShortcutLabel: () => null }))
vi.mock('@/store', () => {
  const state = {
    settings: { defaultTuiAgent: 'claude' },
    openSettingsPage: vi.fn(),
    openSettingsTarget: vi.fn()
  }
  const useAppStore = Object.assign((selector: (s: typeof state) => unknown) => selector(state), {
    getState: () => state
  })
  return { useAppStore }
})
vi.mock('@/lib/agent-catalog', () => ({
  getAgentCatalog: () => [
    { id: 'claude', label: 'Claude Code' },
    { id: 'gemini', label: 'Gemini' },
    { id: 'antigravity', label: 'Antigravity' }
  ],
  AgentIcon: ({ agent }: { agent: string }) => <span data-testid={`mark-${agent}`} />
}))

import { ResearchAgentPicker } from './ResearchAgentPicker'

const detection: Extract<NewTabAgentMenuModel, { state: 'settled' }>['detection'] = {
  detectedIds: ['claude', 'gemini'],
  isLoading: false,
  detectionFailed: false,
  isRefreshing: false,
  needsServerUpdate: false,
  refresh: async () => []
}

function settled(rows: Extract<NewTabAgentMenuModel, { state: 'settled' }>['rows']): void {
  model.current = { state: 'settled', rows, detection }
}

function renderPicker(onPick = vi.fn(), disabled = false): ReturnType<typeof vi.fn> {
  render(
    <ResearchAgentPicker
      workspaceId="wt"
      disabled={disabled}
      label="Start a chat with"
      onPick={onPick}
    >
      Start a chat
    </ResearchAgentPicker>
  )
  return onPick
}

afterEach(() => {
  cleanup()
  model.current = { state: 'loading', placeholderCount: 2 }
})

describe('ResearchAgentPicker as a split button', () => {
  it('starts the default agent in one click, without opening a list', () => {
    settled([
      { kind: 'chat', agent: 'claude' },
      { kind: 'chat', agent: 'gemini' }
    ])
    const onPick = renderPicker()
    const face = screen.getByRole('button', { name: 'Start a chat' })
    expect(face.getAttribute('title')).toBe('Start a chat with Claude Code')
    fireEvent.click(face)
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith('claude')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('takes the first chat the workspace can run when the default cannot chat there', () => {
    settled([
      { kind: 'chat', agent: 'gemini' },
      { kind: 'chat-unavailable', agent: 'claude', reason: 'not-installed' }
    ])
    const onPick = renderPicker()
    fireEvent.click(screen.getByRole('button', { name: 'Start a chat' }))
    expect(onPick).toHaveBeenCalledWith('gemini')
  })

  it('lists the other agents behind the ▾, each with its brand mark', () => {
    settled([
      { kind: 'chat', agent: 'claude' },
      { kind: 'chat', agent: 'gemini' }
    ])
    const onPick = renderPicker()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Choose another agent' }), {
      button: 0,
      ctrlKey: false
    })
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(screen.getByTestId('mark-claude')).toBeTruthy()
    expect(screen.getByTestId('mark-gemini')).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: /Gemini/ }))
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith('gemini')
  })

  it('opens the list instead when no agent can chat yet, and while the agents load', () => {
    settled([{ kind: 'chat-unavailable', agent: 'antigravity', reason: 'not-installed' }])
    const onPick = renderPicker()
    fireEvent.click(screen.getByRole('button', { name: 'Start a chat' }))
    expect(onPick).not.toHaveBeenCalled()
    expect(screen.getByRole('menu')).toBeTruthy()
    cleanup()
    model.current = { state: 'loading', placeholderCount: 2 }
    const again = renderPicker()
    fireEvent.click(screen.getByRole('button', { name: 'Start a chat' }))
    expect(again).not.toHaveBeenCalled()
    expect(screen.getByRole('menu')).toBeTruthy()
  })

  it('disables both halves while a chat is starting', () => {
    settled([{ kind: 'chat', agent: 'claude' }])
    renderPicker(vi.fn(), true)
    expect(screen.getByRole('button', { name: 'Start a chat' })).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Choose another agent' })).toHaveProperty(
      'disabled',
      true
    )
  })
})
