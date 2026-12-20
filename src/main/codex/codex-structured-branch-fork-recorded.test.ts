// The Codex branch against what codex-cli 0.177.0 and 0.179.0 really answered (recorded in
// __fixtures__/codex-thread-fork-recorded.ts): the same calls work on both, a refusal names the
// version that made it, and an app-server that never answers is Codex refusing, not a crash.

import { describe, expect, it, vi } from 'vitest'
import { codexProviderHandle } from '../../shared/agent-session-provider-handle-encoding'
import { agentSessionRecordFixture } from '../native-chat/agent-session-record-test-fixture'
import {
  KEPT_TURN_ID,
  RECORDED_CODEX_FORK,
  SOURCE_THREAD_ID
} from './__fixtures__/codex-thread-fork-recorded'
import type { CodexAppServerRpc } from './codex-app-server-session'
import { codexVersionFromInitialize } from './codex-app-server-version'
import { createCodexBranchFork, forkCodexThread } from './codex-structured-branch-fork'

const VERSIONS = ['0.177.0', '0.179.0'] as const
type Version = (typeof VERSIONS)[number]

// `codex app-server generate-ts` (no --experimental, as the fork's session negotiates none), the
// same for 0.177.0 and 0.179.0.
const THREAD_FORK_PARAM_KEYS = new Set([
  'threadId',
  'path',
  'lastTurnId',
  'model',
  'modelProvider',
  'serviceTier',
  'cwd',
  'approvalPolicy',
  'approvalsReviewer',
  'sandbox',
  'config',
  'baseInstructions',
  'developerInstructions',
  'ephemeral',
  'threadSource',
  'excludeTurns'
])
const THREAD_TURNS_LIST_PARAM_KEYS = new Set([
  'threadId',
  'cursor',
  'limit',
  'sortDirection',
  'itemsView'
])

class RecordedRpcError extends Error {
  constructor(
    readonly code: number,
    message: string
  ) {
    super(`codex app-server thread/fork failed: ${message}`)
  }
}

/** An app-server answering as the recorded one did: the fork through a turn it holds, its newest
 *  turn, or the recorded refusal for a turn or thread it does not. */
function recordedRpc(version: Version): {
  rpc: Pick<CodexAppServerRpc, 'request'>
  calls: { method: string; params: Record<string, unknown> }[]
} {
  const recorded = RECORDED_CODEX_FORK[version]
  const calls: { method: string; params: Record<string, unknown> }[] = []
  return {
    calls,
    rpc: {
      request: async (method, params = {}) => {
        calls.push({ method, params })
        if (method === 'thread/fork') {
          if (params.threadId !== SOURCE_THREAD_ID) {
            throw new RecordedRpcError(-32600, recorded.errors.missingThread.message)
          }
          if (params.lastTurnId !== undefined && params.lastTurnId !== KEPT_TURN_ID) {
            throw new RecordedRpcError(-32600, recorded.errors.unknownTurn.message)
          }
          return recorded.fork
        }
        if (method === 'thread/turns/list' && params.threadId === recorded.forkId) {
          return recorded.turnsList
        }
        throw new Error(`unexpected ${method}`)
      }
    }
  }
}

describe.each(VERSIONS)('Codex %s, as recorded', (version) => {
  const recorded = RECORDED_CODEX_FORK[version]

  it('reads its version from the user agent initialize answers', () => {
    expect(codexVersionFromInitialize(recorded.initialize)).toBe(version)
  })

  it('forks through the kept turn and adopts the copy only once it ends there', async () => {
    const { rpc, calls } = recordedRpc(version)
    expect(await forkCodexThread(rpc, SOURCE_THREAD_ID, KEPT_TURN_ID, version)).toEqual({
      ok: true,
      providerSessionId: recorded.forkId
    })
    expect(calls.map((call) => call.method)).toEqual(['thread/fork', 'thread/turns/list'])
    expect(Object.keys(calls[0]!.params).every((key) => THREAD_FORK_PARAM_KEYS.has(key))).toBe(true)
    expect(
      Object.keys(calls[1]!.params).every((key) => THREAD_TURNS_LIST_PARAM_KEYS.has(key))
    ).toBe(true)
    // The copy is a new thread forked from the chat's, already saved where adoption looks for it.
    expect(recorded.fork.thread).toMatchObject({
      forkedFromId: SOURCE_THREAD_ID,
      cliVersion: version,
      historyMode: 'paginated',
      turns: []
    })
    expect(recorded.fork.thread.path).toMatch(/\/\.codex\/sessions\/.+\.jsonl$/)
  })

  it('copies the whole thread for Branch chat', async () => {
    const { rpc, calls } = recordedRpc(version)
    expect(await forkCodexThread(rpc, SOURCE_THREAD_ID, null, version)).toEqual({
      ok: true,
      providerSessionId: recorded.forkId
    })
    expect(calls).toEqual([
      { method: 'thread/fork', params: { threadId: SOURCE_THREAD_ID, excludeTurns: true } }
    ])
  })

  it("names its own version when it can't find the turn or the thread", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { rpc } = recordedRpc(version)
    expect(await forkCodexThread(rpc, SOURCE_THREAD_ID, 'not-a-turn', version)).toEqual({
      ok: false,
      reason: 'provider-refused',
      providerVersion: version
    })
    expect(await forkCodexThread(rpc, 'gone-thread', null, version)).toEqual({
      ok: false,
      reason: 'provider-refused',
      providerVersion: version
    })
    expect(warn.mock.calls.flat().join('\n')).toContain('was not found in the source thread')
    warn.mockRestore()
  })
})

describe('createCodexBranchFork refusals', () => {
  const record = agentSessionRecordFixture({
    sessionId: 'aster-chat',
    provider: 'codex',
    accountHome: { variable: 'CODEX_HOME', path: '/home/researcher/.codex' },
    providerHandleChain: [
      {
        linkId: 'created',
        handle: codexProviderHandle(SOURCE_THREAD_ID),
        origin: 'created',
        mintedAtFence: 1,
        observedAt: 0
      }
    ]
  })
  const cut = { kind: 'before-turn' as const, beforeTurnId: 'turn-3', keptTurnId: 'missing-turn' }
  const deps = {
    resolveLaunchArgs: () => [],
    resolveWorkspacePath: async () => '/home/researcher/project',
    resolveEnvironment: async () => ({ PATH: '/usr/bin' }),
    resolveCommand: () => '/usr/local/bin/codex'
  }

  it('hands the version the app-server named to the refusal', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const forkForBranch = createCodexBranchFork({
      ...deps,
      runSession: vi.fn(async (_invocation, body) =>
        body(
          { request: recordedRpc('0.179.0').rpc.request, notify: () => {} },
          {
            codexVersion: '0.179.0'
          }
        )
      )
    })
    expect(await forkForBranch({ record, cut })).toEqual({
      ok: false,
      reason: 'provider-refused',
      providerVersion: '0.179.0'
    })
  })

  it('reads an app-server that dies or hangs as Codex refusing, so nothing claims the chat is gone', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const forkForBranch = createCodexBranchFork({
      ...deps,
      runSession: vi.fn(async () => {
        throw new Error('codex app-server exited before completing the session')
      })
    })
    expect(await forkForBranch({ record, cut })).toEqual({
      ok: false,
      reason: 'provider-refused'
    })
  })
})
