// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  bindResearchHubChat,
  researchHubChatKey,
  researchHubSessionId,
  useResearchHubChat
} from './research-hub-chat'

const chat = (entityId: string, createdAt: number, lastFocusedAt?: number) => ({
  entityId,
  createdAt,
  ...(lastFocusedAt === undefined ? {} : { lastFocusedAt })
})

beforeEach(() => {
  localStorage.clear()
  useResearchHubChat.setState({ sessions: {} })
})

describe('researchHubSessionId', () => {
  it('keeps the chat the person picked while it exists, page chats included', () => {
    const page = chat('writing-chat', 1)
    const hub = chat('hub-chat', 2)
    expect(researchHubSessionId('writing-chat', [page, hub], [hub])).toBe('writing-chat')
  })

  it('falls back to the most recently used hub chat', () => {
    const older = chat('a', 10, 50)
    const newer = chat('b', 20)
    expect(researchHubSessionId('deleted', [older, newer], [older, newer])).toBe('a')
    expect(researchHubSessionId(undefined, [], [])).toBeUndefined()
  })
})

describe('bindResearchHubChat', () => {
  it('remembers one chat per workspace and host', () => {
    const scope = { hostId: 'local', workspaceId: 'wt-1' }
    bindResearchHubChat(scope, 'session-1')
    bindResearchHubChat({ hostId: 'ssh:gpu', workspaceId: 'wt-1' }, 'session-2')
    expect(useResearchHubChat.getState().sessions[researchHubChatKey(scope)]).toBe('session-1')
    expect(JSON.parse(localStorage.getItem('aster.research-hub-chat.v1') ?? '{}')).toEqual({
      '["local","wt-1"]': 'session-1',
      '["ssh:gpu","wt-1"]': 'session-2'
    })
    bindResearchHubChat(scope, null)
    expect(useResearchHubChat.getState().sessions[researchHubChatKey(scope)]).toBeUndefined()
  })
})
