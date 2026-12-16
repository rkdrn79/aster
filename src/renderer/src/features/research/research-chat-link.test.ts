import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'
import type { ChatLinkState } from './research-chat-link'
import type { RuntimeEnvironmentStatus } from '../../../../shared/runtime-host-status'

const { toastError, toastSuccess, openSubagentTab, listeners } = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  openSubagentTab: vi.fn(),
  listeners: new Set<() => void>()
}))

vi.mock('sonner', () => ({ toast: { error: toastError, success: toastSuccess } }))
vi.mock('@/components/tab-bar/subagent-tab-open', () => ({ openSubagentTab }))
// Read lazily: the mocked store answers with whatever `appState` is when a test asks.
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => appState,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}))

let appState: ChatLinkState = {
  unifiedTabsByWorktree: {},
  runtimeStatusByEnvironmentId: new Map(),
  terminalStartupRestorationReady: true
}

const {
  CHAT_LINK_WAIT_MS,
  copyResearchChatLink,
  openResearchChatLink,
  researchChatLinkFor,
  resolveResearchChatLink
} = await import('./research-chat-link')

function chat(overrides: Partial<Tab> = {}): Tab {
  return {
    id: 'tab-1',
    entityId: 'session-1',
    groupId: 'group-1',
    worktreeId: 'repo-1::/work/fold',
    executionHostId: 'local',
    contentType: 'agent-session',
    label: 'Chat',
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 1,
    ...overrides
  }
}

function connectedStatus(): RuntimeEnvironmentStatus {
  return {
    status: {
      runtimeId: 'runtime-1',
      rendererGraphEpoch: 1,
      graphStatus: 'ready',
      authoritativeWindowId: 1,
      desktopWindowStatus: 'available',
      liveTabCount: 0,
      liveLeafCount: 0
    },
    checkedAt: 1
  }
}

function setState(patch: Partial<ChatLinkState>): void {
  appState = { ...appState, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

const LOCAL_LINK = { hostId: 'local', workspaceId: 'repo-1::/work/fold', sessionId: 'session-1' }
const REMOTE_LINK = {
  hostId: 'runtime:gpu',
  workspaceId: 'repo-2::/srv/study',
  sessionId: 'session-7'
}

beforeEach(() => {
  listeners.clear()
  appState = {
    unifiedTabsByWorktree: { 'repo-1::/work/fold': [chat()] },
    runtimeEnvironments: [{ id: 'gpu' }],
    runtimeEnvironmentCatalogHydrated: true,
    runtimeStatusByEnvironmentId: new Map(),
    terminalStartupRestorationReady: true
  }
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('resolveResearchChatLink', () => {
  it('opens a chat on this Mac that exists', () => {
    expect(resolveResearchChatLink(appState, LOCAL_LINK)).toEqual({
      kind: 'open',
      tab: chat()
    })
  })

  it('does not open another host chat that shares the workspace id', () => {
    setState({
      unifiedTabsByWorktree: {
        'repo-1::/work/fold': [chat({ executionHostId: 'runtime:gpu' })]
      }
    })
    expect(resolveResearchChatLink(appState, LOCAL_LINK).kind).toBe('unknown-chat')
  })

  it('says unknown for a chat or a workspace that is not there, once the session is restored', () => {
    expect(resolveResearchChatLink(appState, { ...LOCAL_LINK, sessionId: 'gone' }).kind).toBe(
      'unknown-chat'
    )
    expect(resolveResearchChatLink(appState, { ...LOCAL_LINK, workspaceId: 'nope' }).kind).toBe(
      'unknown-chat'
    )
  })

  it('waits for tabs that are still being restored', () => {
    setState({ terminalStartupRestorationReady: false, unifiedTabsByWorktree: {} })
    expect(resolveResearchChatLink(appState, LOCAL_LINK).kind).toBe('wait')
    expect(resolveResearchChatLink(appState, LOCAL_LINK, true).kind).toBe('unknown-chat')
  })

  it('refuses a host id it cannot read or does not know', () => {
    expect(resolveResearchChatLink(appState, { ...LOCAL_LINK, hostId: '???' }).kind).toBe(
      'unknown-host'
    )
    expect(
      resolveResearchChatLink(appState, { ...REMOTE_LINK, hostId: 'runtime:other' }).kind
    ).toBe('unknown-host')
  })

  it('treats a server that is not connected as offline and one that is connecting as a wait', () => {
    expect(resolveResearchChatLink(appState, REMOTE_LINK).kind).toBe('wait')
    expect(resolveResearchChatLink(appState, REMOTE_LINK, true).kind).toBe('host-offline')
    setState({
      runtimeStatusByEnvironmentId: new Map([
        [
          'gpu',
          {
            status: null,
            remoteControl: {
              state: 'closed',
              pendingRequestCount: 0,
              subscriptionCount: 0,
              reconnectAttempt: 0,
              lastConnectedAt: null,
              lastClose: null,
              lastError: null
            },
            checkedAt: 1
          }
        ]
      ])
    })
    expect(resolveResearchChatLink(appState, REMOTE_LINK).kind).toBe('host-offline')
  })

  it('opens a chat on a connected server', () => {
    setState({
      runtimeStatusByEnvironmentId: new Map([['gpu', connectedStatus()]]),
      unifiedTabsByWorktree: {
        'repo-2::/srv/study': [
          chat({
            id: 'tab-7',
            entityId: 'session-7',
            worktreeId: 'repo-2::/srv/study',
            executionHostId: 'runtime:gpu'
          })
        ]
      }
    })
    const verdict = resolveResearchChatLink(appState, REMOTE_LINK)
    expect(verdict.kind).toBe('open')
  })
})

describe('researchChatLinkFor', () => {
  it('writes the host, workspace and session of the chat', () => {
    expect(researchChatLinkFor(chat())).toBe(
      'aster://chat/local/repo-1%3A%3A%2Fwork%2Ffold/session-1'
    )
  })

  it('has no link for a terminal', () => {
    expect(researchChatLinkFor(chat({ contentType: 'terminal' }))).toBeNull()
  })
})

describe('copyResearchChatLink', () => {
  it('puts the link on the clipboard and confirms', async () => {
    const writeClipboardText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('window', { api: { ui: { writeClipboardText } } })
    await copyResearchChatLink(chat())
    expect(writeClipboardText).toHaveBeenCalledWith(
      'aster://chat/local/repo-1%3A%3A%2Fwork%2Ffold/session-1'
    )
    expect(toastSuccess).toHaveBeenCalledWith('Chat link copied')
    vi.unstubAllGlobals()
  })

  it('says so when the clipboard refuses', async () => {
    vi.stubGlobal('window', {
      api: { ui: { writeClipboardText: vi.fn().mockRejectedValue(new Error('no')) } }
    })
    await copyResearchChatLink(chat())
    expect(toastError).toHaveBeenCalledWith('The link could not be copied.')
    vi.unstubAllGlobals()
  })
})

describe('openResearchChatLink', () => {
  it('opens a known chat in the hub without a message', async () => {
    expect(await openResearchChatLink(LOCAL_LINK)).toBe('open')
    expect(openSubagentTab).toHaveBeenCalledWith(chat())
    expect(toastError).not.toHaveBeenCalled()
  })

  it('says plainly when the chat is unknown', async () => {
    expect(await openResearchChatLink({ ...LOCAL_LINK, sessionId: 'gone' })).toBe('unknown-chat')
    expect(openSubagentTab).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith(
      'This chat is not here. It may belong to another computer, or it was deleted.',
      expect.anything()
    )
  })

  it('says the server is not connected when it never comes up', async () => {
    vi.useFakeTimers()
    const pending = openResearchChatLink(REMOTE_LINK)
    vi.advanceTimersByTime(CHAT_LINK_WAIT_MS + 1)
    expect(await pending).toBe('host-offline')
    expect(toastError).toHaveBeenCalledWith(
      'The server for this chat is not connected. Connect it, then open the link again.',
      expect.anything()
    )
  })

  it('opens the chat as soon as a reconnecting server answers', async () => {
    vi.useFakeTimers()
    const pending = openResearchChatLink(REMOTE_LINK)
    setState({
      runtimeStatusByEnvironmentId: new Map([['gpu', connectedStatus()]]),
      unifiedTabsByWorktree: {
        'repo-2::/srv/study': [
          chat({
            id: 'tab-7',
            entityId: 'session-7',
            worktreeId: 'repo-2::/srv/study',
            executionHostId: 'runtime:gpu'
          })
        ]
      }
    })
    expect(await pending).toBe('open')
    expect(openSubagentTab).toHaveBeenCalledOnce()
  })
})
