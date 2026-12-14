// @vitest-environment happy-dom

// A card's menu offers turning queueing off only to a chat set to queue: in one that steers by
// default, a card the person queued with the queue key has no queueing to turn off.

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  updateSettings: vi.fn(),
  settings: { nativeChatFollowUpMode: 'steer' }
}))

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('@/lib/open-agent-message-sender', () => ({ openAgentMessageSender: vi.fn() }))
vi.mock('@/runtime/structured-conversation-name', () => ({
  useStructuredChatTabConversationName: () => null
}))
vi.mock('../../store', () => {
  const state = { updateSettings: mocks.updateSettings, settings: mocks.settings }
  const useAppStore = (selector: (value: typeof state) => unknown): unknown => selector(state)
  useAppStore.getState = () => state
  return { useAppStore }
})

import { TooltipProvider } from '@/components/ui/tooltip'
import { NativeChatQueuedMessageList } from './NativeChatQueuedMessageList'
import type { StructuredAgentSessionQueuedMessagesController } from './use-structured-agent-session-queued-messages'

afterEach(() => {
  cleanup()
  mocks.updateSettings.mockReset()
})

function renderOneCard(): void {
  const controller: StructuredAgentSessionQueuedMessagesController = {
    cards: [{ messageId: 'draft-1', position: 1, text: 'next', state: 'waiting', hold: 'turn' }],
    queueCapable: true,
    clearCapable: true,
    editCapable: true,
    editor: undefined,
    pause: null,
    resume: vi.fn(async () => false),
    clear: vi.fn(async () => true),
    queuePending: null,
    pending: () => null,
    steer: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    edit: vi.fn(async () => {}),
    steerNewest: vi.fn(() => false)
  }
  render(
    <TooltipProvider delayDuration={0}>
      <NativeChatQueuedMessageList chatWorktreeId={null} controller={controller} />
    </TooltipProvider>
  )
}

it.each([
  ['steers', 'steer', false],
  ['queues', 'queue', true]
])('a chat that %s offers Turn off queueing: %s', async (_case, mode, offered) => {
  mocks.settings.nativeChatFollowUpMode = mode
  renderOneCard()
  fireEvent.pointerDown(screen.getByRole('button', { name: 'More actions' }))
  expect(await screen.findByRole('menuitem', { name: 'Edit message' })).toBeTruthy()
  expect(screen.queryByRole('menuitem', { name: 'Turn off queueing' }) !== null).toBe(offered)
})
