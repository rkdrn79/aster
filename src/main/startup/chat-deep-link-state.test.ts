import { describe, expect, it, vi } from 'vitest'
import { ChatDeepLinkState } from './chat-deep-link-state'
import { chatDeepLink } from '../../shared/chat-share-link'

const FIRST = { hostId: 'local', workspaceId: 'repo-1::/work/a', sessionId: 'one' }
const SECOND = { hostId: 'runtime:env-2', workspaceId: 'repo-2::/srv/b', sessionId: 'two' }

describe('ChatDeepLinkState', () => {
  it('queues a launch link until the renderer consumes it once', () => {
    const state = new ChatDeepLinkState()

    expect(state.capture(['aster', chatDeepLink(FIRST)])).toBe(true)
    expect(state.consume()).toEqual(FIRST)
    expect(state.consume()).toBeNull()
  })

  it('publishes a later link and keeps the newest for renderer recovery', () => {
    const state = new ChatDeepLinkState()
    const publish = vi.fn()

    state.capture(['aster', chatDeepLink(FIRST)])
    expect(state.capture(['aster', chatDeepLink(SECOND)], publish)).toBe(true)

    expect(publish).toHaveBeenCalledWith(SECOND)
    expect(state.consume()).toEqual(SECOND)
  })

  it('ignores other links without replacing a pending one', () => {
    const state = new ChatDeepLinkState()
    state.capture(['aster', chatDeepLink(FIRST)])

    expect(state.capture(['aster', 'aster://skills/share/share_abc'])).toBe(false)
    expect(state.capture(['aster', 'https://example.test/chat/local/a/b'])).toBe(false)
    expect(state.consume()).toEqual(FIRST)
  })
})
