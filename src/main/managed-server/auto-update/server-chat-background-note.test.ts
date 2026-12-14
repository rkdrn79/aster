import { describe, expect, it, vi } from 'vitest'
import { parseAgentSessionOperationTimestamp } from '../../../shared/agent-session-host-authority'
import type { ServerUpdateIdentity } from './server-auto-update-policy'
import type { ServerChatCaller } from './server-chat-activity'
import {
  backgroundNoteOperationId,
  resumeChatsAfterUpdate,
  SERVER_UPDATE_BACKGROUND_NOTE,
  tellChatsBackgroundWorkStopped
} from './server-chat-background-note'
import { cutChatHistory } from './server-chat-cut-history.test-fixture'

const UPDATE: ServerUpdateIdentity = {
  id: 'env-vip:1.2.5>1.2.6@1765675000000',
  at: 1_765_675_000_000
}

/** The new server: `chat-cut`'s reply was cut, every other chat sits on a settled turn. */
function newServer(options: { refuse?: string[] } = {}) {
  const call = vi.fn(async (method: string, params: unknown) => {
    const sessionId = String(
      Reflect.get(Object(params), 'sessionId') ??
        Reflect.get(Object(Reflect.get(Object(params), 'envelope')), 'sessionId')
    )
    switch (method) {
      case 'agentSession.history':
        return sessionId === 'chat-cut'
          ? cutChatHistory()
          : { ok: true, page: { items: [], submissions: [], fence: 7 } }
      case 'agentSession.continueInterrupted':
        return { sessionId, outcome: 'continued' }
      case 'agentSession.send':
        return options.refuse?.includes(sessionId)
          ? { ok: false, refusal: { code: 'stale_fence' } }
          : { ok: true, value: { clientMessageId: 'm' } }
      default:
        throw new Error(`unexpected ${method}`)
    }
  })
  const caller: ServerChatCaller = { statusSnapshot: async () => [], call }
  const sends = () =>
    call.mock.calls
      .filter(([method]) => method === 'agentSession.send')
      .map(([, params]) => {
        const envelope: unknown = Reflect.get(Object(params), 'envelope')
        return {
          sessionId: String(Reflect.get(Object(envelope), 'sessionId')),
          operationId: String(Reflect.get(Object(envelope), 'clientOperationId'))
        }
      })
  return { caller, call, sends }
}

describe('telling chats an update ended their background work', () => {
  it('tells only the chats whose shells or subagents the update ended, once each', async () => {
    const server = newServer()
    const told = new Set<string>()
    const result = await resumeChatsAfterUpdate(
      server.caller,
      {
        // `chat-cut` was mid-reply with a shell running; `chat-recent` only moved recently.
        mayCut: ['chat-cut', 'chat-recent'],
        background: ['chat-cut', 'chat-shell', 'chat-subagent', 'chat-shell'],
        update: UPDATE
      },
      told
    )
    expect(result).toEqual({ continued: ['chat-cut'], told: ['chat-shell', 'chat-subagent'] })
    // The cut chat is carried on by its continuation; a second message would only repeat it.
    expect(server.sends().map((send) => send.sessionId)).toEqual(['chat-shell', 'chat-subagent'])
    expect(server.call).toHaveBeenCalledWith(
      'agentSession.send',
      expect.objectContaining({
        envelope: expect.objectContaining({ sessionId: 'chat-shell', expectedRuntimeFence: 7 }),
        body: {
          kind: 'message',
          role: 'user',
          blocks: [{ type: 'text', text: SERVER_UPDATE_BACKGROUND_NOTE }]
        },
        delivery: 'queue-if-active'
      })
    )
    expect(SERVER_UPDATE_BACKGROUND_NOTE).toMatch(/server update stopped the background work/)
    expect(SERVER_UPDATE_BACKGROUND_NOTE).toMatch(/restart anything still needed/)
  })

  it('sends nothing to chats that were truly idle', async () => {
    const server = newServer()
    const result = await resumeChatsAfterUpdate(
      server.caller,
      { mayCut: ['chat-recent'], background: [], update: UPDATE },
      new Set()
    )
    expect(result).toEqual({ continued: [], told: [] })
    expect(server.sends()).toEqual([])
  })

  it('tells a chat once per update however often the note is retried', async () => {
    const server = newServer()
    const told = new Set<string>()
    await tellChatsBackgroundWorkStopped(server.caller, UPDATE, ['chat-shell'], told)
    expect(
      await tellChatsBackgroundWorkStopped(server.caller, UPDATE, ['chat-shell'], told)
    ).toEqual([])
    expect(server.sends()).toHaveLength(1)

    const next: ServerUpdateIdentity = {
      id: 'env-vip:1.2.6>1.2.7@1765700000000',
      at: 1_765_700_000_000
    }
    expect(await tellChatsBackgroundWorkStopped(server.caller, next, ['chat-shell'], told)).toEqual(
      ['chat-shell']
    )
    const [first, second] = server.sends().map((send) => send.operationId)
    expect(first).not.toBe(second)
  })

  it('names each note by its update and chat, so the host replays a resend instead of repeating it', () => {
    const id = backgroundNoteOperationId(UPDATE, 'chat-shell')
    expect(id).toBe(backgroundNoteOperationId(UPDATE, 'chat-shell'))
    expect(id).not.toBe(backgroundNoteOperationId(UPDATE, 'chat-other'))
    // The host admits a new operation only in its `<13-digit ms>-<32 hex>` form, dated recently.
    expect(parseAgentSessionOperationTimestamp(id)).toBe(UPDATE.at)
  })

  it('leaves a chat that refused the note untold, so a later try may still reach it', async () => {
    const server = newServer({ refuse: ['chat-shell'] })
    const told = new Set<string>()
    expect(
      await tellChatsBackgroundWorkStopped(server.caller, UPDATE, ['chat-shell'], told)
    ).toEqual([])
    expect(told.size).toBe(0)
  })
})
