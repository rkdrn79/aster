// Aster's long-chat summary on a Codex chat, through the shipped host, journal and Codex adapter:
// Codex's own `thread/compact/start` (which takes no focus) and the app-server notifications a
// compaction emits. Only the Codex child is fake.

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type {
  CodexAppServerConnection,
  CodexAppServerConnectionHandlers,
  openCodexAppServerConnection
} from '../codex/codex-app-server-connection'
import { codexTurnLifecycleFake } from '../codex/codex-turn-lifecycle-fake'
import { AGENT_SESSION_AUTO_COMPACTION_PRESENTATION } from '../../shared/agent-session-auto-compact'
import { computeAgentSessionPayloadFingerprint } from '../../shared/agent-session-mutation-envelope'
import { readAgentJournalTurn } from '../../shared/agent-session-turn-record'
import { projectStructuredItemsToNativeChat } from '../../shared/structured-agent-session-projection'
import {
  HOST_TEST_SESSION as SESSION,
  HOST_TEST_THREAD as THREAD,
  hostTestAttachParams,
  hostTestMessage
} from '../native-chat/agent-session-wire/structured-agent-session-host-test-data'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import { createStructuredAgentSessionLogger } from '../native-chat/agent-session-wire/structured-agent-session-logger'
import { scriptedCodexTransport } from './scripted-codex-transport.test-fixture'
import {
  compactStructuredAgentSession,
  structuredChatCanCompact
} from './structured-agent-session-auto-compact'
import {
  ensureStructuredAgentSessionHost,
  stopStructuredAgentSessionRuntime
} from './structured-agent-session-runtime'

const CALLER = { callerKey: 'trusted-local:chat-handoff:codex-test' }
const MARK = { contextPercent: 79, thresholdPercent: 78 }

let root: string
let host: StructuredAgentSessionHost
let handlers: CodexAppServerConnectionHandlers | undefined
let requests: { method: string; params: unknown }[]
let turns: ReturnType<typeof codexTurnLifecycleFake>
let operations = 0

const operationId = (): string => `${Date.now()}-${(++operations).toString(16).padStart(32, '0')}`

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-codex-auto-compact-'))
  requests = []
  turns = codexTurnLifecycleFake(
    THREAD,
    () => (method, params) => handlers?.onNotification?.(method, params)
  )
  const openConnection: typeof openCodexAppServerConnection = async (
    _launch,
    connectionHandlers = {}
  ) => {
    handlers = connectionHandlers
    const connection: CodexAppServerConnection = {
      pid: 4321,
      closed: false,
      request: async (method, params) => {
        requests.push({ method, params })
        if (method === 'thread/start' || method === 'thread/resume') {
          return { thread: { id: THREAD } }
        }
        if (method === 'turn/start') {
          return turns.routes['turn/start']()
        }
        return {}
      },
      notify: () => {},
      respond: () => {},
      respondWithError: () => {},
      close: async () => true
    }
    return connection
  }
  host = await ensureStructuredAgentSessionHost({
    logger: createStructuredAgentSessionLogger(),
    stateDirectory: root,
    hostId: 'local',
    claimKeyId: 'key-1',
    resolveWorkspacePath: async () => root,
    resolveLaunchArgs: () => [],
    resolveClaudeAuthPolicy: () => ({ account: 'managed' }),
    resolveCodexCommand: () => 'codex',
    resolveEnvironment: async () => ({ PATH: process.env.PATH }),
    ...scriptedCodexTransport(openConnection)
  })
  const attachParams = hostTestAttachParams(null, { providerHandle: undefined })
  attachParams.envelope.clientOperationId = operationId()
  const attached = await host.attach(CALLER, attachParams)
  if (!attached.ok) {
    throw new Error(JSON.stringify(attached.refusal))
  }
})

afterEach(async () => {
  await stopStructuredAgentSessionRuntime()
  await rm(root, { recursive: true, force: true })
})

it("summarizes a Codex chat with Codex's own compaction, and draws one status row for it", async () => {
  expect(structuredChatCanCompact(host, SESSION)).toBe(true)
  await expect(
    compactStructuredAgentSession(host, CALLER, { sessionId: SESSION, mark: MARK })
  ).resolves.toEqual({ compacted: true })
  // Codex's compaction request names the thread and nothing else: it takes no focus.
  await vi.waitFor(() =>
    expect(requests.filter((entry) => entry.method === 'thread/compact/start')).toEqual([
      { method: 'thread/compact/start', params: { threadId: THREAD } }
    ])
  )

  // What the app-server sends for a compaction, the canonical item and the deprecated notice.
  handlers?.onNotification?.('turn/started', {
    threadId: THREAD,
    turn: { id: 'turn-compact', status: 'inProgress' }
  })
  handlers?.onNotification?.('item/completed', {
    threadId: THREAD,
    turnId: 'turn-compact',
    item: { type: 'contextCompaction', id: 'compact' }
  })
  handlers?.onNotification?.('thread/compacted', { threadId: THREAD, turnId: 'turn-compact' })
  handlers?.onNotification?.('turn/completed', {
    threadId: THREAD,
    turn: { id: 'turn-compact', status: 'completed' }
  })
  await vi.waitFor(async () => {
    await host.flushStreamedEvents(SESSION)
    const { items } = await host.journalSnapshot(SESSION)
    const turn = items.map((item) => readAgentJournalTurn(item.body)).find(Boolean)
    expect(turn).toMatchObject({ state: 'completed', outcome: 'success' })
  })

  const { items } = await host.journalSnapshot(SESSION)
  const rows = projectStructuredItemsToNativeChat(items)
  expect(rows.filter((row) => row.role === 'user')).toEqual([])
  const texts = rows.flatMap((row) =>
    row.blocks.flatMap((block) => (block.type === 'text' ? [block] : []))
  )
  expect(
    texts.filter((block) => block.presentation === AGENT_SESSION_AUTO_COMPACTION_PRESENTATION)
  ).toEqual([expect.objectContaining({ text: expect.stringContaining('· 79%') })])
  expect(texts.filter((block) => block.presentation === 'compaction')).toHaveLength(1)
})

it('is refused as busy while a Codex turn runs', async () => {
  const body = hostTestMessage('launch seed 3')
  const sent = await host.send(CALLER, {
    envelope: {
      sessionId: SESSION,
      clientOperationId: operationId(),
      expectedRuntimeFence: host.deps.store.getRecord(SESSION)?.lease.runtimeFence ?? null,
      payloadFingerprint: computeAgentSessionPayloadFingerprint({
        method: 'agentSession.send',
        sessionId: SESSION,
        fields: { body }
      })
    },
    body
  })
  expect(sent).toMatchObject({ ok: true })
  await vi.waitFor(() => expect(requests.some((entry) => entry.method === 'turn/start')).toBe(true))
  turns.start()
  await vi.waitFor(() => expect(host.currentWork(SESSION)?.working()).toBe(true))
  await expect(
    compactStructuredAgentSession(host, CALLER, { sessionId: SESSION, mark: MARK })
  ).resolves.toMatchObject({ compacted: false, reason: 'busy' })
  expect(requests.some((entry) => entry.method === 'thread/compact/start')).toBe(false)
})
