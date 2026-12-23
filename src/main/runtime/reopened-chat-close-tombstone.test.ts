/**
 * A chat a paired client closed and then opened again reaches that client.
 *
 * Closing a tab leaves a selection tombstone for every client that saw the worktree
 * (`ClientSessionTabSelectionStore.forgetTabs`); it filters the tab out of each frame that client
 * gets until a frame no longer lists the tab. When the chat is published again before such a frame
 * (Undo, the Closed list or a deep link right after the close, or a publish racing the close), the
 * tombstone used to stick: the host listed the chat as open, and the client that closed it never
 * saw it again, as a reveal does not lift it and `session.tabs.activate` checks the same filtered
 * view.
 */
import { afterEach, expect, it, vi } from 'vitest'
import { setStructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-registry'
import type { RuntimeMobileSessionTabsResult } from '../../shared/runtime-types'
import {
  CLAUDE_STRUCTURED_AGENT_SESSION_RUNTIME_CAPABILITY,
  STRUCTURED_AGENT_SESSION_RUNTIME_CAPABILITY
} from '../../shared/agent-session-runtime-capabilities'

// Fragments stay side-effect ordered: mocks, then lifecycle, then fixtures.
const { OrcaRuntimeService, HEADLESS_RUNTIME_WINDOW_ID } =
  await import('./orca-runtime-test-mocks.spec')
await import('./orca-runtime-test-lifecycle.spec')
const { store, TEST_WORKTREE_ID } = await import('./orca-runtime-test-fixtures.spec')

const WT = TEST_WORKTREE_ID

afterEach(() => setStructuredAgentSessionHost(null))
const CHAT = 'claude_chat_a'
const CHAT_TAB = `agent-session:${CHAT}`

function pairedRuntime() {
  const runtime = new OrcaRuntimeService(store)
  runtime.setPtyController({
    spawn: vi.fn(async () => ({ id: 'pty-1' })),
    write: () => true,
    kill: () => true,
    getForegroundProcess: async () => null
  })
  // A headless server (`orca serve`) publishes a ready graph with no window behind it.
  runtime.syncWindowGraph(HEADLESS_RUNTIME_WINDOW_ID, { tabs: [], leaves: [] })
  const desktop: RuntimeMobileSessionTabsResult[] = []
  runtime.onMobileSessionTabsChanged((snapshot) => desktop.push(snapshot), 'desktop-1')
  return { runtime, desktop }
}

function publish(runtime: InstanceType<typeof OrcaRuntimeService>, activate: boolean) {
  return runtime.publishStructuredAgentSessionTab({
    workspaceId: WT,
    sessionId: CHAT,
    agent: 'claude',
    activate
  })
}

function lists(snapshot: RuntimeMobileSessionTabsResult | undefined): boolean {
  return snapshot?.tabs.some((tab) => tab.id === CHAT_TAB) ?? false
}

async function seenBy(
  runtime: InstanceType<typeof OrcaRuntimeService>,
  clientNavigationId?: string
): Promise<boolean> {
  return lists(await runtime.listMobileSessionTabs(`id:${WT}`, clientNavigationId))
}

it('shows a chat opened again right after its close to the client that closed it', async () => {
  const { runtime, desktop } = pairedRuntime()
  await runtime.createTerminal(`id:${WT}`)
  await publish(runtime, false)
  expect(lists(desktop.at(-1))).toBe(true)

  await runtime.closeMobileSessionTab(`id:${WT}`, CHAT_TAB, {
    reason: 'user',
    clientNavigationId: 'desktop-1'
  })
  expect(lists(desktop.at(-1))).toBe(false)

  // The Closed list's reveal, before any other frame reached this client.
  await publish(runtime, true)

  expect(await seenBy(runtime)).toBe(true)
  expect(lists(desktop.at(-1))).toBe(true)
  expect(await seenBy(runtime, 'desktop-1')).toBe(true)
})

it('a background publish of a chat still listed shows it again to a client that hid it', async () => {
  const { runtime, desktop } = pairedRuntime()
  await runtime.createTerminal(`id:${WT}`)
  await publish(runtime, false)
  await runtime.closeMobileSessionTab(`id:${WT}`, CHAT_TAB, {
    reason: 'user',
    clientNavigationId: 'desktop-1'
  })
  await publish(runtime, true)
  const before = desktop.length

  // A second, quiet open (a create's own publish, say) must still reach the client.
  await publish(runtime, false)

  expect(desktop.length).toBeGreaterThanOrEqual(before)
  expect(lists(desktop.at(-1))).toBe(true)
  expect(await seenBy(runtime, 'desktop-1')).toBe(true)
})

it('leaves no tombstone when the chat was published again while its close ran', async () => {
  const { runtime, desktop } = pairedRuntime()
  await runtime.createTerminal(`id:${WT}`)
  await publish(runtime, false)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the close reads only `close` and the title projection only `getRecord` from this host stub.
  setStructuredAgentSessionHost({
    deps: { store: { getRecord: () => null } },
    // A create or send racing the close publishes the chat while its provider stops.
    close: async () =>
      runtime.projectStructuredAgentSessionTab({
        workspaceId: WT,
        sessionId: CHAT,
        agent: 'claude',
        activate: false
      })
  } as never)

  await runtime.closeMobileSessionTab(`id:${WT}`, CHAT_TAB, {
    reason: 'user',
    clientNavigationId: 'desktop-1'
  })

  expect(await seenBy(runtime)).toBe(true)
  expect(await seenBy(runtime, 'desktop-1')).toBe(true)
  expect(lists(desktop.at(-1))).toBe(true)
})

it('still hides a chat closed for good from the client that closed it', async () => {
  const { runtime, desktop } = pairedRuntime()
  await runtime.createTerminal(`id:${WT}`)
  await publish(runtime, false)
  await runtime.closeMobileSessionTab(`id:${WT}`, CHAT_TAB, {
    reason: 'user',
    clientNavigationId: 'desktop-1'
  })
  await runtime.createTerminal(`id:${WT}`)

  expect(await seenBy(runtime)).toBe(false)
  expect(lists(desktop.at(-1))).toBe(false)
})

it("activating a chat sees past the caller's own close tombstone, and lifts it for that caller", async () => {
  const { runtime, desktop } = pairedRuntime()
  runtime.onMobileSessionTabsChanged(() => {}, 'phone-1')
  await runtime.createTerminal(`id:${WT}`)
  await publish(runtime, false)
  await runtime.closeMobileSessionTab(`id:${WT}`, CHAT_TAB, {
    reason: 'user',
    clientNavigationId: 'desktop-1'
  })
  // Listed again by a path that is not an open (a startup restore, say): still hidden from both.
  runtime.projectStructuredAgentSessionTab({
    workspaceId: WT,
    sessionId: CHAT,
    agent: 'claude',
    activate: false
  })
  expect(await seenBy(runtime)).toBe(true)
  expect(await seenBy(runtime, 'desktop-1')).toBe(false)

  const { RpcDispatcher } = await import('./rpc/dispatcher')
  const { SESSION_TAB_METHODS } = await import('./rpc/methods/session-tabs')
  const dispatcher = new RpcDispatcher({ runtime, methods: SESSION_TAB_METHODS })
  const replies: string[] = []
  await dispatcher.dispatchStreaming(
    {
      id: 'activate-1',
      authToken: 'token',
      method: 'session.tabs.activate',
      params: { worktree: `id:${WT}`, tabId: CHAT_TAB, navigation: 'caller', notifyClients: false }
    },
    (reply) => replies.push(reply),
    {
      clientKind: 'runtime',
      pairedDeviceId: 'desktop-1',
      clientCapabilities: [
        STRUCTURED_AGENT_SESSION_RUNTIME_CAPABILITY,
        CLAUDE_STRUCTURED_AGENT_SESSION_RUNTIME_CAPABILITY
      ]
    }
  )

  expect(JSON.parse(replies[0] ?? '{}')).toMatchObject({ ok: true })
  expect(await seenBy(runtime, 'desktop-1')).toBe(true)
  expect(lists(desktop.at(-1))).toBe(true)
  // Only the caller's tombstone lifts; another client still waits for its own open.
  expect(await seenBy(runtime, 'phone-1')).toBe(false)
})
