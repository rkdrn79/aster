// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Taking chats off the sidebar's Closed list: nothing is deleted, Undo puts them back where they
// were, and the list stays tidy across restarts.

type ToastOptions = { id: string; action: { label: string; onClick: () => void } }
const toasts = vi.hoisted(() => ({
  toast: vi.fn<(message: string, options: ToastOptions) => void>()
}))
vi.mock('sonner', () => toasts)

const { clearResearchClosedChats, removeResearchClosedChat } =
  await import('./research-closed-chat-actions')
const {
  closeResearchHubChatTab,
  readResearchHubClosedChatTabs,
  researchHubClosedChatTabs,
  useResearchHubChatTabs
} = await import('./research-hub-chat-tabs')

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }
const KEY = '["local","wt-1"]'
const STACK = [
  { sessionId: 'old', index: 0, name: 'Seed sweep' },
  { sessionId: 'mid', index: 1, name: 'Method draft' },
  { sessionId: 'sub', index: 2, hidden: true as const },
  { sessionId: 'new', index: 0, name: 'Ablation plan' }
]

const ids = () => researchHubClosedChatTabs(SCOPE).map((entry) => entry.sessionId)
function undo(): void {
  const [, options] = toasts.toast.mock.calls.at(-1) ?? []
  expect(options?.action.label).toBe('Undo')
  options?.action.onClick()
}

beforeEach(() => {
  localStorage.clear()
  toasts.toast.mockReset()
  useResearchHubChatTabs.setState({ tabs: { [KEY]: ['a'] }, closed: { [KEY]: STACK } })
})

describe('removing a closed chat from the list', () => {
  it('takes only that row off, says so, and Undo puts it back in its place', () => {
    removeResearchClosedChat(SCOPE, { sessionId: 'mid', name: 'Method draft' })
    expect(ids()).toEqual(['old', 'sub', 'new'])
    expect(toasts.toast.mock.calls[0]?.[0]).toBe('Removed ‘Method draft’ from Closed')
    undo()
    expect(ids()).toEqual(['old', 'mid', 'sub', 'new'])
  })

  it('names a chat closed before names were kept as "Closed chat"', () => {
    removeResearchClosedChat(SCOPE, { sessionId: 'old', name: null })
    expect(toasts.toast.mock.calls[0]?.[0]).toBe('Removed ‘Closed chat’ from Closed')
  })

  it('stays off the list after a restart', () => {
    removeResearchClosedChat(SCOPE, { sessionId: 'new', name: 'Ablation plan' })
    expect(readResearchHubClosedChatTabs()[KEY]?.map((entry) => entry.sessionId)).toEqual([
      'old',
      'mid',
      'sub'
    ])
  })

  it('lists the chat again, as a new entry, when it is opened and closed again later', () => {
    removeResearchClosedChat(SCOPE, { sessionId: 'mid', name: 'Method draft' })
    closeResearchHubChatTab(SCOPE, 'mid', ['a', 'mid'], { name: 'Method draft', at: 9 })
    expect(researchHubClosedChatTabs(SCOPE).at(-1)).toMatchObject({ sessionId: 'mid', at: 9 })
  })

  it('keeps what was closed since when Undo puts a row back', () => {
    removeResearchClosedChat(SCOPE, { sessionId: 'old', name: 'Seed sweep' })
    closeResearchHubChatTab(SCOPE, 'a', ['a'], { name: 'Fresh chat' })
    undo()
    expect(ids()).toEqual(['old', 'mid', 'sub', 'new', 'a'])
  })
})

describe('clearing the Closed list', () => {
  it('takes every listed chat off without asking, keeps a hidden subtask tab, and Undo restores', () => {
    clearResearchClosedChats(SCOPE)
    expect(ids()).toEqual(['sub'])
    expect(toasts.toast.mock.calls[0]?.[0]).toBe('Cleared the Closed list')
    undo()
    expect(ids()).toEqual(['old', 'mid', 'sub', 'new'])
  })

  it('does nothing, and says nothing, when the list is already empty', () => {
    useResearchHubChatTabs.setState({ closed: { [KEY]: [STACK[2]] } })
    clearResearchClosedChats(SCOPE)
    expect(toasts.toast).not.toHaveBeenCalled()
    expect(ids()).toEqual(['sub'])
  })
})
