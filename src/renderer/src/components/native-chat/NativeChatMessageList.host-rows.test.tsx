// @vitest-environment happy-dom

import '@testing-library/jest-dom/vitest'

import { cleanup, render, screen, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { NativeChatMessage } from '../../../../shared/native-chat-types'
import { NativeChatHostRowsContext, type NativeChatHostRow } from './native-chat-host-rows'
import { NativeChatMessageList } from './NativeChatMessageList'
import { installNativeChatMessageListTestViewport } from './native-chat-message-list-test-viewport'
import type { NativeChatLiveSession } from './use-native-chat-live-session'

function text(
  id: string,
  role: 'user' | 'assistant',
  words: string,
  timestamp: number
): NativeChatMessage {
  return { id, role, blocks: [{ type: 'text', text: words }], timestamp, source: 'transcript' }
}

const session: NativeChatLiveSession = {
  messages: [
    text('user-1', 'user', 'Run the sweep', 10),
    text('assistant-1', 'assistant', 'Proposed two runs', 20),
    text('user-2', 'user', 'Thanks, go on', 40)
  ],
  status: 'ready',
  sessionId: 'session-1',
  agent: 'codex',
  hasMore: false,
  loadingEarlier: false,
  olderHistoryGeneration: 0,
  loadEarlier: vi.fn(),
  readPhase: 'ready'
}

function renderList(rows: readonly NativeChatHostRow[]): void {
  render(
    <NativeChatHostRowsContext.Provider value={rows}>
      <NativeChatMessageList session={session} isWorking={false} expandSignal={false} />
    </NativeChatHostRowsContext.Provider>
  )
}

/** What the transcript draws, top to bottom: each message's words and each host row's id. */
function drawnInOrder(): string[] {
  const column = document.querySelector('[data-native-chat-window]')
  if (!(column instanceof HTMLElement)) {
    throw new Error('The transcript window did not render')
  }
  return [
    ...column.querySelectorAll<HTMLElement>('[data-native-chat-host-row], p, [data-message-id]')
  ]
    .map(
      (element) => element.getAttribute('data-native-chat-host-row') ?? element.textContent ?? ''
    )
    .filter((value) => /^(host:|Run the sweep|Proposed two runs|Thanks, go on)/.test(value))
}

describe('NativeChatMessageList host rows', () => {
  let restoreViewport = (): void => {}
  beforeAll(() => {
    restoreViewport = installNativeChatMessageListTestViewport()
  })
  afterAll(() => restoreViewport())
  afterEach(cleanup)

  it('draws a host row between the messages by its time, among the conversation', () => {
    renderList([
      { id: 'host:between', at: 30, node: <p>Approve this run?</p> },
      { id: 'host:last', at: 99, node: <p>Claim mismatch</p> }
    ])
    expect(drawnInOrder()).toEqual([
      'Run the sweep',
      'Proposed two runs',
      'host:between',
      'Thanks, go on',
      'host:last'
    ])
    const row = document.querySelector<HTMLElement>('[data-native-chat-host-row="host:between"]')
    if (!row) {
      throw new Error('The host row did not render')
    }
    expect(within(row).getByText('Approve this run?')).toBeInTheDocument()
  })

  it('draws the plain conversation for a chat whose host has no rows', () => {
    renderList([])
    expect(drawnInOrder()).toEqual(['Run the sweep', 'Proposed two runs', 'Thanks, go on'])
    expect(screen.queryByText('Approve this run?')).toBeNull()
  })
})
