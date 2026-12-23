// @vitest-environment happy-dom
/**
 * Opening a chat on purpose clears this window's own marks that it was closed, so the host frame
 * the reveal brings is not filtered out again: a chat whose launch this window cancelled, or whose
 * close is still pending here, would otherwise stay hidden while its host lists it.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RuntimeMobileSessionTabsResult } from '../../../shared/runtime-types'
import { toRuntimeExecutionHostId } from '../../../shared/execution-host'

const mocks = vi.hoisted(() => ({
  call: vi.fn(),
  supports: vi.fn(),
  environmentIdFor: vi.fn()
}))

vi.mock('@/runtime/runtime-rpc-client', () => ({
  callRuntimeRpc: mocks.call,
  runtimeEnvironmentSupportsCapability: mocks.supports
}))

vi.mock('./worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: mocks.environmentIdFor
}))

import { revealStructuredSession } from './activate-ai-vault-structured-session'
import {
  hasStructuredAgentSessionLaunchCancellationTombstone,
  markStructuredAgentSessionLaunchCancelledSilently,
  resetStructuredAgentLaunchRegistryForTests
} from './structured-agent-session-launch-registry'
import {
  isWebSessionCloseIntentPending,
  recordWebSessionCloseIntent,
  resetWebSessionCloseIntentForTests
} from '@/runtime/web-session-close-intent'
import { suppressCancelledStructuredSessionTabs } from '@/runtime/structured-agent-session-tab-retirement'

const ENV = 'env-1'
const WORKSPACE = 'repo-1::/srv/project'
const SESSION = 'claude_chat_a'
const HOST_TAB = `agent-session:${SESSION}`

function hostFrame(): RuntimeMobileSessionTabsResult {
  return {
    worktree: WORKSPACE,
    publicationEpoch: 'headless:1',
    snapshotVersion: 4,
    activeGroupId: 'group-1',
    activeTabId: HOST_TAB,
    activeTabType: 'agent-session',
    tabGroups: [{ id: 'group-1', activeTabId: HOST_TAB, tabOrder: [HOST_TAB] }],
    tabs: [
      {
        type: 'agent-session',
        id: HOST_TAB,
        title: 'Claude',
        sessionId: SESSION,
        agent: 'claude',
        isActive: true
      }
    ]
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  resetStructuredAgentLaunchRegistryForTests()
  resetWebSessionCloseIntentForTests()
  mocks.call.mockResolvedValue({ ok: true })
  mocks.supports.mockResolvedValue(true)
  mocks.environmentIdFor.mockReturnValue(ENV)
})

afterEach(() => {
  resetStructuredAgentLaunchRegistryForTests()
  resetWebSessionCloseIntentForTests()
})

it('lets the host frame a reveal brings through after this window cancelled the launch', async () => {
  // Closed while its first send was still starting: the launch was cancelled here.
  markStructuredAgentSessionLaunchCancelledSilently(
    WORKSPACE,
    SESSION,
    toRuntimeExecutionHostId(ENV)
  )
  const target = { kind: 'environment', environmentId: ENV } as const
  expect(suppressCancelledStructuredSessionTabs(hostFrame(), target, () => {}).tabs).toEqual([])
  mocks.call.mockClear()

  await expect(
    revealStructuredSession({ worktreeId: WORKSPACE, sessionId: SESSION })
  ).resolves.toBe('revealed')

  expect(hasStructuredAgentSessionLaunchCancellationTombstone(WORKSPACE, SESSION)).toBe(false)
  expect(suppressCancelledStructuredSessionTabs(hostFrame(), target).tabs).toHaveLength(1)
  // No second close goes to the host for the chat the person just opened.
  expect(mocks.call).not.toHaveBeenCalledWith(
    expect.anything(),
    'session.tabs.close',
    expect.anything()
  )
})

it('drops a pending close of the chat being opened, so its host frame is applied', async () => {
  recordWebSessionCloseIntent({ environmentId: ENV }, WORKSPACE, HOST_TAB, Date.now())
  expect(
    isWebSessionCloseIntentPending({ environmentId: ENV }, WORKSPACE, HOST_TAB, Date.now())
  ).toBe(true)

  await revealStructuredSession({ worktreeId: WORKSPACE, sessionId: SESSION })

  expect(
    isWebSessionCloseIntentPending({ environmentId: ENV }, WORKSPACE, HOST_TAB, Date.now())
  ).toBe(false)
})

it('leaves the marks of other chats alone', async () => {
  recordWebSessionCloseIntent({ environmentId: ENV }, WORKSPACE, 'agent-session:other', Date.now())
  markStructuredAgentSessionLaunchCancelledSilently(
    WORKSPACE,
    'other',
    toRuntimeExecutionHostId(ENV)
  )

  await revealStructuredSession({ worktreeId: WORKSPACE, sessionId: SESSION })

  expect(hasStructuredAgentSessionLaunchCancellationTombstone(WORKSPACE, 'other')).toBe(true)
  expect(
    isWebSessionCloseIntentPending(
      { environmentId: ENV },
      WORKSPACE,
      'agent-session:other',
      Date.now()
    )
  ).toBe(true)
})
