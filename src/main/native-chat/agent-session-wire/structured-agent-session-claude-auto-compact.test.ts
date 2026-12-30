// Aster's long-chat summary on the shipping Claude adapter: the host's `/compact` with its focus,
// answered by the stream-json frames Claude 2.1.283 wrote for a real `/compact`, and the one status
// row the chat draws for it.

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  AGENT_SESSION_AUTO_COMPACTION_PRESENTATION,
  LONG_CHAT_COMPACT_FOCUS
} from '../../../shared/agent-session-auto-compact'
import { computeAgentSessionPayloadFingerprint } from '../../../shared/agent-session-mutation-envelope'
import { readAgentJournalTurn } from '../../../shared/agent-session-turn-record'
import { projectStructuredItemsToNativeChat } from '../../../shared/structured-agent-session-projection'
import { CAPTURED_COMPACT_SUCCEEDS } from '../../claude/claude-captured-compact-frames.test-fixture'
import { claudeCompactCommandText } from '../../claude/claude-structured-command-dispatch'
import { ClaudeStructuredSessionAdapter } from '../../claude/claude-structured-session-adapter'
import {
  fakeClaude,
  PROVIDER_SESSION_ID,
  type FakeConnection
} from '../../claude/claude-structured-session-test-support'
import type { AgentSessionRecordStore } from '../../runtime/agent-session-record-store'
import { openTestAgentSessionRecordStore } from '../../runtime/agent-session-record-store-test-harness'
import { compactStructuredAgentSession } from '../../runtime/structured-agent-session-auto-compact'
import { structuredClaudeLifecycleEvent } from '../../runtime/structured-claude-runtime-adapter'
import { StructuredAgentSessionHost } from './structured-agent-session-host'
import {
  HOST_TEST_NOW as NOW,
  HOST_TEST_SESSION as SESSION,
  hostTestAttachParams,
  hostTestMessage,
  hostTestOperationId,
  resetHostTestOperationIds
} from './structured-agent-session-host-test-data'
import { openTestJournalHostDatabase } from '../agent-session-journal/journal-host-database-test-support'
import { createStructuredAgentSessionLogger } from './structured-agent-session-logger'
import { claudeAndCodexDeclared } from './structured-agent-session-adapter-router-test-support'

const CALLER = { callerKey: 'trusted-local:chat-handoff:test' }
const MARK = { contextPercent: 81, thresholdPercent: 78 }

let root: string
let store: AgentSessionRecordStore
let host: StructuredAgentSessionHost
let adapter: ClaudeStructuredSessionAdapter
let claude: ReturnType<typeof fakeClaude>

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-claude-auto-compact-'))
  resetHostTestOperationIds()
  // No echo of its own: each test writes the frames Claude would.
  claude = fakeClaude({ replayUuid: null })
  adapter = new ClaudeStructuredSessionAdapter({
    resolveLaunch: async () => ({
      pathToClaudeCodeExecutable: 'claude',
      options: {},
      cwd: root,
      claudeConfigDir: join(root, 'claude-home'),
      providerSessionId: PROVIDER_SESSION_ID,
      resumeLeafUuid: null,
      resumesTranscript: false,
      continuesChain: false
    }),
    onEvent: (event) => {
      const mapped = structuredClaudeLifecycleEvent(event)
      if (mapped) {
        void host.handleAdapterEvent(mapped)
      }
    },
    onDispatchSettledLate: (settlement) => void host.settleLateDispatch(settlement),
    openConnection: claude.openConnection,
    readProcessStartTime: async () => 1_700_000_000_000,
    now: () => NOW + 7
  })
  store = await openTestAgentSessionRecordStore(root)
  host = new StructuredAgentSessionHost({
    agents: claudeAndCodexDeclared(),
    logger: createStructuredAgentSessionLogger(),
    store,
    adapter: Object.assign(adapter, { supportsCreate: () => true }),
    journalDatabase: openTestJournalHostDatabase(root),
    claimKeyId: 'key-1',
    mintSpawnToken: () => 'spawn-a',
    now: () => NOW
  })
  const attached = await host.attach(
    CALLER,
    hostTestAttachParams(null, {
      provider: 'claude',
      agent: 'claude',
      accountHome: { variable: 'CLAUDE_CONFIG_DIR', path: join(root, 'claude-home') },
      providerHandle: { kind: 'claude', sessionId: PROVIDER_SESSION_ID, leafUuid: null }
    })
  )
  expect(attached).toMatchObject({ ok: true })
  await vi.waitFor(() => expect(host.readStatusSummary(SESSION)?.hostExecutionPhase).toBe('ready'))
})

afterEach(async () => {
  await adapter.closeAll()
  await host.flushAllStreamedEvents()
  await rm(root, { recursive: true, force: true })
})

/** The frame that carried `text` to Claude, its words, and the child it went to. */
async function sent(text: string) {
  return vi.waitFor(() => {
    for (const connection of claude.connections) {
      const frame = connection.sent.find((message) => JSON.stringify(message).includes(text))
      if (frame) {
        const payload: unknown = frame.message
        const content: unknown =
          payload && typeof payload === 'object' ? Reflect.get(payload, 'content') : undefined
        const words = Array.isArray(content)
          ? content
              .map((block: unknown) => String(Reflect.get(Object(block), 'text') ?? ''))
              .join('')
          : String(content)
        return { connection, uuid: String(frame.uuid), words }
      }
    }
    throw new Error(`nothing sent ${text}`)
  })
}

/** Claude's recorded `/compact`, answering the input Aster sent as `uuid`. */
function replayCapturedCompact(connection: FakeConnection, uuid: string): void {
  const capturedUuid = CAPTURED_COMPACT_SUCCEEDS.flatMap((event) =>
    'sent' in event ? [event.sent.uuid] : []
  )[0]!
  for (const event of CAPTURED_COMPACT_SUCCEEDS) {
    if ('frame' in event) {
      const frame: Record<string, unknown> = JSON.parse(
        JSON.stringify(event.frame).replaceAll(capturedUuid, uuid)
      )
      // Every captured frame carried the capture's session id; this chat's is its own.
      connection.handlers.onMessage?.({ ...frame, session_id: PROVIDER_SESSION_ID })
    }
  }
}

it("summarizes in place with Aster's focus, and the chat shows one status row, not the person's message", async () => {
  await expect(
    compactStructuredAgentSession(host, CALLER, { sessionId: SESSION, mark: MARK })
  ).resolves.toEqual({ compacted: true })
  const { connection, uuid, words } = await sent('/compact ')
  expect(words).toBe(claudeCompactCommandText(LONG_CHAT_COMPACT_FOCUS))
  for (const kept of ['instructions and preferences', 'decision', 'promise', 'next steps']) {
    expect(words).toContain(kept)
  }
  replayCapturedCompact(connection, uuid)

  await vi.waitFor(async () => {
    await host.flushStreamedEvents(SESSION)
    const { items } = await host.journalSnapshot(SESSION)
    const turn = items.map((item) => readAgentJournalTurn(item.body)).find(Boolean)
    expect(turn).toMatchObject({ state: 'completed', outcome: 'success' })
  })
  // The same provider session goes on: no fresh one, no seed.
  expect(claude.connections).toHaveLength(1)
  expect(connection.closed).toBe(false)

  const { items } = await host.journalSnapshot(SESSION)
  const rows = projectStructuredItemsToNativeChat(items)
  expect(rows.filter((row) => row.role === 'user')).toEqual([])
  const notices = rows.flatMap((row) =>
    row.blocks.filter(
      (block) =>
        block.type === 'text' && block.presentation === AGENT_SESSION_AUTO_COMPACTION_PRESENTATION
    )
  )
  expect(notices).toEqual([
    {
      type: 'text',
      text: 'The chat got long, so Aster started a summary · 81%',
      presentation: AGENT_SESSION_AUTO_COMPACTION_PRESENTATION,
      autoCompaction: MARK
    }
  ])
  // The agent's own divider still marks where the summary replaced the history.
  expect(
    rows.some((row) =>
      row.blocks.some((block) => block.type === 'text' && block.presentation === 'compaction')
    )
  ).toBe(true)
})

it('is refused as busy while a turn runs, and sends Claude nothing', async () => {
  const body = hostTestMessage('train the next seed')
  await host.send(CALLER, {
    envelope: {
      sessionId: SESSION,
      clientOperationId: hostTestOperationId(),
      expectedRuntimeFence: store.getRecord(SESSION)?.lease.runtimeFence ?? 1,
      payloadFingerprint: computeAgentSessionPayloadFingerprint({
        method: 'agentSession.send',
        sessionId: SESSION,
        fields: { body }
      })
    },
    body
  })
  await sent('train the next seed')
  await expect(
    compactStructuredAgentSession(host, CALLER, { sessionId: SESSION, mark: MARK })
  ).resolves.toMatchObject({ compacted: false, reason: 'busy' })
  expect(
    claude.connections.some((connection) =>
      connection.sent.some((message) => JSON.stringify(message).includes('/compact'))
    )
  ).toBe(false)
})
