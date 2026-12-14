// The model fallback against the production runtime, adapter, record store and host, with only the
// Claude CLI process scripted: a routed worker whose provider refuses its model moves to the next chain
// entry and the request goes out again.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeAgentSessionPayloadFingerprint } from '../../shared/agent-session-mutation-envelope'
import { claudeSessionIdForOrcaSession } from '../claude/claude-structured-launch-resolution'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import { hostTestMessage } from '../native-chat/agent-session-wire/structured-agent-session-host-test-data'
import { createScriptedClaudeRuntime } from './structured-claude-scripted-runtime-test-support'
import { registerModelRoute } from './structured-model-fallback-install'

const SESSION = 'claude-model-fallback-host'
const CALLER = { callerKey: 'client-1' }
let operations = 0
let claude = createScriptedClaudeRuntime([SESSION])

afterEach(async () => {
  await claude.dispose()
  claude = createScriptedClaudeRuntime([SESSION])
})

async function started(options: Record<string, string>): Promise<StructuredAgentSessionHost> {
  claude.behave(SESSION, { sendsNoStartFrame: true })
  const host = await claude.install()
  await expect(
    host.attach(CALLER, claude.attachParams(SESSION, null, { options }))
  ).resolves.toMatchObject({ ok: true })
  await vi.waitFor(() =>
    expect(host.collaboratorsForTests().sessions.get(SESSION)?.child?.phase).toBe('ready')
  )
  return host
}

async function send(host: StructuredAgentSessionHost, text: string): Promise<void> {
  const body = hostTestMessage(text)
  const sent = await host.send(CALLER, {
    envelope: {
      sessionId: SESSION,
      clientOperationId: `${Date.now()}-${(++operations).toString(16).padStart(32, '0')}`,
      expectedRuntimeFence: host.deps.store.getRecord(SESSION)?.lease.runtimeFence ?? 0,
      payloadFingerprint: computeAgentSessionPayloadFingerprint({
        method: 'agentSession.send',
        sessionId: SESSION,
        fields: { body }
      })
    },
    body
  })
  expect(sent, JSON.stringify(sent)).toMatchObject({ ok: true })
}

const PROVIDER_SESSION = claudeSessionIdForOrcaSession(SESSION)

/** What the CLI writes back for a send: the echo that opens the turn, then its result, then idle. */
function answer(refused: boolean, text: string) {
  return async (
    message: Record<string, unknown>,
    beforeDispatch?: () => void | Promise<void>
  ): Promise<void> => {
    const child = claude.child(SESSION)
    await beforeDispatch?.()
    child.calls.push('send')
    child.handlers.onMessage?.({ ...message, session_id: PROVIDER_SESSION })
    if (refused) {
      // Claude Code 2.1.x on a 429: a synthetic assistant error, then an error result.
      child.handlers.onMessage?.({
        type: 'assistant',
        uuid: `refused-${String(++operations)}`,
        session_id: PROVIDER_SESSION,
        parent_tool_use_id: null,
        error: 'rate_limit',
        is_api_error_message: true,
        message: { model: '<synthetic>', role: 'assistant', content: [{ type: 'text', text }] }
      })
    }
    child.handlers.onMessage?.({
      type: 'result',
      subtype: 'success',
      is_error: refused,
      result: text,
      session_id: PROVIDER_SESSION,
      uuid: `result-${String(++operations)}`
    })
    // The SDK holds a result back until the CLI says it is idle.
    child.handlers.onMessage?.({
      type: 'system',
      subtype: 'session_state_changed',
      state: 'idle',
      uuid: `state-${String(++operations)}`,
      session_id: PROVIDER_SESSION
    })
  }
}

describe('a routed Claude worker whose model the provider refuses', () => {
  it('moves to the next chain entry and sends the request again', async () => {
    const host = await started({ model: 'fable', effort: 'high' })
    await expect(
      registerModelRoute(host, SESSION, {
        category: 'writing',
        provider: 'claude',
        chain: [
          { model: 'fable', effort: 'high' },
          { model: 'opus', effort: 'high' }
        ],
        index: 0
      })
    ).resolves.toEqual({ ok: true })
    const sends: string[] = []
    const first = answer(true, 'API Error: Request rejected (429)')
    const second = answer(false, 'Done')
    claude.child(SESSION).connection.send = (message, beforeDispatch) => {
      sends.push(JSON.stringify(message))
      return (sends.length === 1 ? first : second)(message, beforeDispatch)
    }

    await send(host, 'Tighten the abstract')

    await vi.waitFor(() => expect(host.deps.store.getRecord(SESSION)?.routing?.index).toBe(1), {
      timeout: 10_000
    })
    expect(host.deps.store.getRecord(SESSION)?.options?.model).toBe('opus')
    await vi.waitFor(() => expect(sends).toHaveLength(2), { timeout: 10_000 })
    // The request is the person's own words again, not a paraphrase.
    expect(sends[1]).toContain('Tighten the abstract')
    const rows = (await host.journalSnapshot(SESSION)).items.flatMap((item) =>
      item.body.kind === 'status' && item.body.tone === 'warning' ? [item.body.text] : []
    )
    expect(rows.join('\n')).toContain('from fable to opus')
  }, 60_000)

  it('leaves a chat that was never routed alone', async () => {
    const host = await started({ model: 'fable' })
    const sends: string[] = []
    const refuse = answer(true, 'API Error: Request rejected (429)')
    claude.child(SESSION).connection.send = (message, beforeDispatch) => {
      sends.push(JSON.stringify(message))
      return refuse(message, beforeDispatch)
    }
    await send(host, 'Tighten the abstract')
    await vi.waitFor(() => expect(sends).toHaveLength(1))
    await host.flushStreamedEvents(SESSION)
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(sends).toHaveLength(1)
    expect(host.deps.store.getRecord(SESSION)?.options?.model).toBe('fable')
  })
})
