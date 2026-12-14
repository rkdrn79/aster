import './rpc/unused-default-rpc-methods.test-fixture'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeAgentSessionPayloadFingerprint } from '../../shared/agent-session-mutation-envelope'
import type { AgentJournalRenderItem } from '../../shared/agent-session-journal-types'
import type { AgentSessionSubscribeEvent } from '../../shared/agent-session-wire'
import { agentSessionTranscriptRows } from '../../shared/agent-session-context-clear'
import { STRUCTURED_AGENT_SESSION_RUNTIME_CAPABILITY } from '../../shared/protocol-version'
import { initializeResearchProject } from '../../research-harness/research-project.mjs'
import { writeStateNote } from '../../research-harness/research-state-brief.mjs'
import { fakeClaude } from './claude-structured-fake-connection-test-fixture'
import { claudeSessionIdForOrcaSession } from '../claude/claude-structured-launch-resolution'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-registry'
import type { OrcaRuntimeService } from './orca-runtime'
import type { RpcRequest, RpcResponse } from './rpc/core'
import { RpcDispatcher } from './rpc/dispatcher'
import { STRUCTURED_AGENT_SESSION_METHODS } from './rpc/methods/structured-agent-session'
import {
  ensureStructuredAgentSessionHost,
  stopStructuredAgentSessionRuntime
} from './structured-agent-session-runtime'
import { createStructuredAgentSessionLogger } from '../native-chat/agent-session-wire/structured-agent-session-logger'

const SESSION = 'claude-handoff-1'
const PROVIDER_SESSION = claudeSessionIdForOrcaSession(SESSION)
const WORKSPACE = 'workspace-handoff'
const CLIENT = {
  clientKind: 'runtime' as const,
  clientCapabilities: [STRUCTURED_AGENT_SESSION_RUNTIME_CAPABILITY]
}

const { resolveSessionFilePath } = vi.hoisted(() => ({ resolveSessionFilePath: vi.fn() }))
vi.mock('../native-chat/session-file-resolver', () => ({ resolveSessionFilePath }))

let operations = 0
const STAMP = Date.now().toString()
function operationId(): string {
  operations += 1
  return `${STAMP}-${operations.toString(16).padStart(32, '0')}`
}

function envelope(method: string, fields: Record<string, unknown>, fence: number | null) {
  return {
    sessionId: SESSION,
    clientOperationId: operationId(),
    expectedRuntimeFence: fence,
    payloadFingerprint: computeAgentSessionPayloadFingerprint({
      method,
      sessionId: SESSION,
      fields
    })
  }
}

let claude: ReturnType<typeof fakeClaude>
let root: string
let project: string
let dispatcher: RpcDispatcher

async function call(method: string, params: unknown): Promise<RpcResponse> {
  const replies: RpcResponse[] = []
  const request: RpcRequest = { id: `req-${operations}`, authToken: 'token', method, params }
  await dispatcher.dispatchStreaming(request, (raw) => replies.push(JSON.parse(raw)), CLIENT)
  return replies[0]!
}

async function ok(method: string, params: unknown): Promise<unknown> {
  const response = await call(method, params)
  expect(response, JSON.stringify(response)).toMatchObject({ ok: true })
  return response.ok ? response.result : undefined
}

async function subscribe(): Promise<AgentSessionSubscribeEvent[]> {
  const frames: AgentSessionSubscribeEvent[] = []
  await dispatcher.dispatchStreaming(
    {
      id: 'subscribe-1',
      authToken: 'token',
      method: 'agentSession.subscribe',
      params: { sessionId: SESSION }
    },
    (raw) => {
      const response: { ok: boolean; result?: AgentSessionSubscribeEvent } = JSON.parse(raw)
      if (response.ok && response.result) {
        frames.push(response.result)
      }
    },
    CLIENT
  )
  return frames
}

function itemsOf(frames: AgentSessionSubscribeEvent[]): AgentJournalRenderItem[] {
  const items = new Map<string, AgentJournalRenderItem>()
  for (const frame of frames) {
    const rows =
      frame.type === 'snapshot' || frame.type === 'reset'
        ? frame.page.items
        : frame.type === 'batch'
          ? frame.batch.items
          : []
    for (const row of rows) {
      items.set(row.itemId, row)
    }
  }
  return [...items.values()].sort((left, right) => left.sequence - right.sequence)
}

/** The fence `agentSession.create` answered with. */
function createdFence(result: unknown): number {
  const value: unknown = result && typeof result === 'object' ? Reflect.get(result, 'value') : null
  const fence: unknown = value && typeof value === 'object' ? Reflect.get(value, 'fence') : null
  if (typeof fence !== 'number') {
    throw new Error(`agentSession.create answered without a fence: ${JSON.stringify(result)}`)
  }
  return fence
}

function textOf(item: AgentJournalRenderItem): string {
  return item.body.kind === 'message'
    ? item.body.blocks.map((block) => (block.type === 'text' ? block.text : '')).join('')
    : ''
}

function sentText(message: Record<string, unknown>): string {
  const payload: unknown = message.message
  const content: unknown =
    payload && typeof payload === 'object' ? Reflect.get(payload, 'content') : undefined
  if (typeof content === 'string') {
    return content
  }
  return Array.isArray(content)
    ? content
        .map((block: unknown) => {
          const text: unknown = block && typeof block === 'object' ? Reflect.get(block, 'text') : ''
          return typeof text === 'string' ? text : ''
        })
        .join('')
    : ''
}

beforeEach(async () => {
  operations = 0
  root = await mkdtemp(join(tmpdir(), 'orca-claude-handoff-'))
  project = await realpath(await mkdtemp(join(tmpdir(), 'orca-handoff-project-')))
  await initializeResearchProject(project)
  await writeStateNote(project, { section: 'next-step', text: 'Compare seeds once the job ends' })
  const transcriptDir = join(root, 'claude-home', 'projects', 'workspace')
  await mkdir(transcriptDir, { recursive: true })
  resolveSessionFilePath.mockResolvedValue(join(transcriptDir, `${PROVIDER_SESSION}.jsonl`))
  claude = fakeClaude(PROVIDER_SESSION, { followLaunchSession: true })
  const cleanups = new Map<string, () => void>()
  const location = {
    executionHostId: 'local',
    wslDistro: null,
    workspaceId: WORKSPACE,
    workspaceKind: 'git-worktree' as const
  }
  const runtime = {
    getRuntimeId: () => 'runtime-1',
    getClientSettings: () => ({ experimentalNativeChat: true }),
    getStructuredAgentSessionCreateSupport: async () => ({ supported: true }),
    structuredAgentSessionLaunchSeedOptions: () => undefined,
    resolveStructuredAgentSessionCreateIntent: async (input: { envelope: unknown }) => ({
      location,
      provider: 'claude' as const,
      agent: 'claude',
      accountHome: { variable: 'CLAUDE_CONFIG_DIR' as const, path: join(root, 'claude-home') },
      runtimeKind: 'native' as const,
      envelope: input.envelope
    }),
    publishStructuredAgentSessionTab: vi.fn(),
    ensureStructuredAgentSessionHost: () =>
      ensureStructuredAgentSessionHost({
        logger: createStructuredAgentSessionLogger(),
        stateDirectory: root,
        hostId: 'local',
        claimKeyId: 'key-1',
        resolveWorkspacePath: async () => project,
        resolveCodexCommand: () => '/usr/local/bin/codex',
        resolveClaudeCommand: () => '/usr/local/bin/claude',
        readProcessStartTime: async (pid: number) => pid * 10,
        resolveAgentLaunchEnv: () => ({}),
        resolveEnvironment: async () => ({ PATH: '/usr/bin' }),
        resolveShellEnvironmentPolicy: () => ({ inheritAll: true, names: [] }),
        resolveLaunchArgs: () => [],
        resolveClaudeAuthPolicy: () => ({ account: 'system' as const }),
        openClaudeConnection: claude.openConnection,
        claudeCliFlags: { supports: async () => false, prewarm: () => {}, observeExit: () => {} }
      }).then(() => undefined),
    registerSubscriptionCleanup: (id: string, dispose: () => void) => cleanups.set(id, dispose),
    cleanupSubscription: (id: string) => cleanups.get(id)?.(),
    cleanupSubscriptionsByPrefix: () => {}
  }
  dispatcher = new RpcDispatcher({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the stub answers every runtime call agentSession.* makes here, as the Claude integration suite's does.
    runtime: runtime as unknown as OrcaRuntimeService,
    methods: STRUCTURED_AGENT_SESSION_METHODS
  })
})

afterEach(async () => {
  await stopStructuredAgentSessionRuntime()
  await rm(root, { recursive: true, force: true })
  await rm(project, { recursive: true, force: true })
})

describe('agentSession.handOff on a structured Claude chat', () => {
  it('continues the same transcript in a fresh session seeded with the state brief', async () => {
    const worktree = `id:${WORKSPACE}`
    const created = await ok('agentSession.create', {
      envelope: envelope('agentSession.create', { worktree, agent: 'claude' }, null),
      worktree,
      agent: 'claude'
    })
    const stream = await subscribe()
    const body = { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'List files' }] }
    await ok('agentSession.send', {
      envelope: envelope('agentSession.send', { body }, createdFence(created)),
      body
    })
    const first = claude.live()
    first.handlers.onMessage?.({
      type: 'assistant',
      session_id: PROVIDER_SESSION,
      uuid: 'assistant-leaf',
      parent_tool_use_id: null,
      message: { role: 'assistant', content: [{ type: 'text', text: 'Two files.' }] }
    })
    first.handlers.onMessage?.({
      type: 'result',
      subtype: 'success',
      session_id: PROVIDER_SESSION,
      uuid: 'result-1'
    })
    await getStructuredAgentSessionHost()?.flushStreamedEvents(SESSION)

    const result = await ok('agentSession.handOff', {
      sessionId: SESSION
    })
    expect(result).toMatchObject({
      handedOff: true,
      mark: { brief: 'full', trigger: 'request' },
      seedClientMessageId: expect.any(String)
    })
    await getStructuredAgentSessionHost()?.flushStreamedEvents(SESSION)

    // A fresh provider session in the same chat: the old child closed, the new one is not a resume.
    expect(claude.connections).toHaveLength(2)
    expect(first.closed).toBe(true)
    const fresh = claude.live()
    // The mocked resolver finds a transcript for any id, so the fresh id may launch as a resume.
    const freshSession = fresh.launch.options.sessionId ?? fresh.launch.options.resume
    expect(freshSession).toEqual(expect.any(String))
    expect(freshSession).not.toBe(PROVIDER_SESSION)

    // The seed carries the brief, the agent's note and the chat's recent requests.
    const seed = fresh.sent.map(sentText).find((text) => text.includes('Handoff brief'))
    expect(seed).toBeDefined()
    expect(seed).toContain('# Aster state brief')
    expect(seed).toContain('Compare seeds once the job ends')
    expect(seed).toContain('- List files')

    // The transcript keeps everything before the divider.
    const items = itemsOf(stream)
    const divider = items.find(
      (item) => item.body.kind === 'status' && item.body.presentation === 'handed-off'
    )
    expect(divider?.body).toMatchObject({
      kind: 'status',
      handoff: { brief: 'full', seedTokens: expect.any(Number) },
      contextClear: expect.any(Object)
    })
    const shown = agentSessionTranscriptRows(items).map(textOf)
    expect(shown).toContain('List files')
    expect(shown).toContain('Two files.')
    expect(shown.some((text) => text.includes('Handoff brief'))).toBe(true)
  })

  it('refuses while a turn is running and leaves the chat as it was', async () => {
    const worktree = `id:${WORKSPACE}`
    const created = await ok('agentSession.create', {
      envelope: envelope('agentSession.create', { worktree, agent: 'claude' }, null),
      worktree,
      agent: 'claude'
    })
    const body = { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'Train' }] }
    await ok('agentSession.send', {
      envelope: envelope('agentSession.send', { body }, createdFence(created)),
      body
    })
    await getStructuredAgentSessionHost()?.flushStreamedEvents(SESSION)
    const result = await ok('agentSession.handOff', {
      sessionId: SESSION
    })
    expect(result).toMatchObject({ handedOff: false, reason: 'busy' })
    expect(claude.connections).toHaveLength(1)
    expect(claude.live().closed).toBe(false)
  })
})
