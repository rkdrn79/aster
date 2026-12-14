import { describe, expect, it } from 'vitest'
import type {
  AgentJournalItemBody,
  AgentJournalRenderItem
} from '../../shared/agent-session-journal-types'
import type { AgentSessionModelRouting } from '../../shared/agent-session-model-routing'
import { ModelFallbackRouter, type ModelFallbackHost } from './structured-model-fallback'

const SESSION = 'session-model-fallback'
const NOW = Date.parse('2026-12-14T12:00:00Z')

function item(
  itemId: string,
  body: AgentJournalItemBody,
  turnItemId?: string
): AgentJournalRenderItem {
  return {
    itemId,
    revision: 1,
    body,
    sequence: 1,
    observedAt: NOW,
    ...(turnItemId ? { turnScope: { kind: 'turn' as const, turnItemId } } : {})
  }
}

/** One failed request: the user's message, the turn that ended `failure`, and the provider's error row. */
function failedRequest(
  errorText: string,
  options: { turnId?: string; user?: string; tool?: boolean; frame?: string } = {}
): AgentJournalRenderItem[] {
  const turnId = options.turnId ?? 'turn-1'
  return [
    item('u1', {
      kind: 'message',
      role: 'user',
      blocks: [{ type: 'text', text: options.user ?? 'Review figure 3' }]
    }),
    item(`turn:${turnId}`, {
      kind: 'turn',
      turnId,
      state: 'completed',
      outcome: 'failure',
      userItemId: 'u1'
    }),
    ...(options.tool
      ? [
          item(
            'tool-1',
            { kind: 'tool-call', name: 'Edit', input: {}, state: 'completed' },
            `turn:${turnId}`
          )
        ]
      : []),
    item(
      'e1',
      {
        kind: 'status',
        tone: 'error',
        text: errorText,
        ...(options.frame
          ? {
              providerFrame: {
                provider: 'claude',
                kind: 'result',
                payload: {
                  head: options.frame,
                  byteLength: options.frame.length,
                  digest: 'x',
                  truncated: false
                }
              }
            }
          : {})
      },
      `turn:${turnId}`
    )
  ]
}

function rig(chain: AgentSessionModelRouting['chain'], provider: 'claude' | 'codex' = 'claude') {
  let routing: AgentSessionModelRouting | null = {
    category: 'writing',
    provider,
    chain,
    index: 0
  }
  let items: AgentJournalRenderItem[] = []
  const calls: {
    setModel: [string, string | null][]
    sends: { key: string; text: string }[]
    notes: string[]
    logs: Record<string, unknown>[]
    warnings: unknown[]
  } = { setModel: [], sends: [], notes: [], logs: [], warnings: [] }
  const host: ModelFallbackHost = {
    getRouting: () => routing,
    advanceRouting: (_id, expected, next) => {
      if (routing?.index !== expected) {
        return Promise.resolve(false)
      }
      routing = next
      return Promise.resolve(true)
    },
    readJournal: () => Promise.resolve({ items, submissions: [] }),
    setModel: (_id, model, effort) => {
      calls.setModel.push([model, effort])
      return Promise.resolve(true)
    },
    sendRequest: (_id, key, text) => {
      calls.sends.push({ key, text })
      return Promise.resolve(true)
    },
    note: (_id, text) => {
      calls.notes.push(text)
      return Promise.resolve()
    },
    logRoute: (_id, record) => {
      calls.logs.push(record)
      return Promise.resolve()
    },
    warn: (_message, fields) => calls.warnings.push(fields),
    now: () => NOW
  }
  return {
    router: new ModelFallbackRouter(host),
    calls,
    fail: (next: AgentJournalRenderItem[], turnId = 'turn-1') => {
      items = next
      return { requestId: turnId }
    },
    routing: () => routing
  }
}

const CHAIN = [
  { model: 'fable', effort: 'high' },
  { model: 'opus', effort: 'high' },
  { model: 'sonnet', effort: 'medium' }
]

describe('ModelFallbackRouter', () => {
  it('moves a worker whose model was not found to the next entry and sends the request again', async () => {
    const t = rig(CHAIN)
    const { requestId } = t.fail(
      failedRequest(
        "There's an issue with the selected model (fable). It may not exist or you may not have access to it.",
        { frame: JSON.stringify({ type: 'assistant', error: 'model_not_found' }) }
      )
    )
    await t.router.onFailure(SESSION, requestId)

    expect(t.calls.setModel).toEqual([['opus', 'high']])
    expect(t.calls.sends).toEqual([{ key: 'turn-1:1', text: 'Review figure 3' }])
    expect(t.routing()).toMatchObject({ index: 1, handledTurnId: 'turn-1' })
    expect(t.calls.logs).toEqual([
      expect.objectContaining({
        category: 'writing',
        chosen: 'opus',
        attempt: 1,
        reason: 'model_not_found',
        fallbackOf: 'fable'
      })
    ])
    expect(t.calls.notes[0]).toContain('from fable to opus')
  })

  it('moves on a 429 and on an overloaded provider, through the real Claude and Codex words', async () => {
    const cases: [string, 'claude' | 'codex', string][] = [
      ['API Error: Request rejected (429)', 'claude', 'rate_limit'],
      ['API Error: 529 upstream overloaded', 'claude', 'overloaded'],
      ["You've hit your limit · resets 3pm", 'claude', 'rate_limit'],
      [
        "The 'gpt-qa-nonexistent' model is not supported when using Codex with a ChatGPT account.",
        'codex',
        'model_entitlement'
      ]
    ]
    for (const [text, provider, reason] of cases) {
      const t = rig(CHAIN, provider)
      await t.router.onFailure(SESSION, t.fail(failedRequest(text)).requestId)
      expect(t.calls.logs[0], text).toMatchObject({ reason, attempt: 1 })
    }
  })

  it('skips a model the provider says is resting, to the next one available', async () => {
    const t = rig(CHAIN)
    t.router.cooldowns.arm('claude', 'opus', 'rate_limit', NOW + 3_600_000)
    await t.router.onFailure(
      SESSION,
      t.fail(failedRequest('API Error: Request rejected (429)')).requestId
    )
    expect(t.calls.setModel[0]).toEqual(['sonnet', 'medium'])
    expect(t.routing()?.index).toBe(2)
  })

  it('stops with a notice, and does not move, for a failure another model would not fix', async () => {
    for (const text of [
      'Invalid API key · Please run /login',
      'Prompt is too long',
      'API Error: Claude Code is unable to respond to this request, which appears to violate our Usage Policy'
    ]) {
      const t = rig(CHAIN)
      await t.router.onFailure(SESSION, t.fail(failedRequest(text)).requestId)
      expect(t.calls.setModel, text).toEqual([])
      expect(t.calls.sends, text).toEqual([])
      expect(t.calls.notes[0], text).toContain('did not switch models')
      expect(t.routing()?.stoppedAt).toBeUndefined()
      // The same failure seen again is not announced twice.
      await t.router.onFailure(SESSION, 'turn-1')
      expect(t.calls.notes).toHaveLength(1)
    }
  })

  it('does not act on a failure that is not a refusal at all', async () => {
    const t = rig(CHAIN)
    await t.router.onFailure(SESSION, t.fail(failedRequest('something odd happened')).requestId)
    expect(t.calls.notes).toEqual([])
    expect(t.calls.logs).toEqual([])
  })

  it('walks the chain once, then shows a plain notice and never loops', async () => {
    const t = rig(CHAIN.slice(0, 2))
    await t.router.onFailure(
      SESSION,
      t.fail(failedRequest('API Error: Request rejected (429)')).requestId
    )
    expect(t.routing()?.index).toBe(1)
    await t.router.onFailure(
      SESSION,
      t.fail(failedRequest('API Error: Request rejected (429)', { turnId: 'turn-2' }), 'turn-2')
        .requestId
    )
    expect(t.routing()?.stoppedAt).toBe(NOW)
    expect(t.calls.notes.at(-1)).toContain('No model left for writing work')
    expect(t.calls.logs.at(-1)).toMatchObject({ detail: 'exhausted', chosen: null })
    const sent = t.calls.sends.length
    await t.router.onFailure(
      SESSION,
      t.fail(failedRequest('API Error: Request rejected (429)', { turnId: 'turn-3' }), 'turn-3')
        .requestId
    )
    expect(t.calls.sends).toHaveLength(sent)
    expect(t.calls.notes.filter((note) => note.includes('No model left'))).toHaveLength(1)
  })

  it('asks the new model to continue, not to start over, when the failed turn had done work', async () => {
    const t = rig(CHAIN)
    await t.router.onFailure(
      SESSION,
      t.fail(failedRequest('API Error: 529 upstream overloaded', { tool: true })).requestId
    )
    expect(t.calls.sends[0].text).toContain('switched you to opus')
    expect(t.calls.sends[0].text).not.toContain('Review figure 3')
  })

  it('moves one step for one failure, however many times it is reported', async () => {
    const t = rig(CHAIN)
    const { requestId } = t.fail(failedRequest('API Error: Request rejected (429)'))
    await Promise.all([
      t.router.onFailure(SESSION, requestId),
      t.router.onFailure(SESSION, requestId)
    ])
    expect(t.calls.setModel).toHaveLength(1)
    expect(t.routing()?.index).toBe(1)
  })

  it('leaves a chat that was never routed alone', async () => {
    const t = rig(CHAIN)
    t.fail(failedRequest('API Error: Request rejected (429)'))
    const unrouted = new ModelFallbackRouter({ ...rigHost(t), getRouting: () => null })
    await unrouted.onFailure(SESSION, 'turn-1')
    expect(t.calls.setModel).toEqual([])
  })

  it('picks up a first turn that failed before the chat was registered', async () => {
    const t = rig(CHAIN)
    t.fail(failedRequest('API Error: Request rejected (429)'))
    await t.router.reconcile(SESSION)
    expect(t.calls.setModel).toEqual([['opus', 'high']])
  })

  it('puts an effort the next model does not take at its floor', async () => {
    const t = rig([
      { model: 'opus', effort: 'high' },
      { model: 'haiku', effort: 'high' }
    ])
    await t.router.onFailure(
      SESSION,
      t.fail(failedRequest('API Error: Request rejected (429)')).requestId
    )
    expect(t.calls.setModel).toEqual([['haiku', null]])
  })
})

function rigHost(t: ReturnType<typeof rig>): ModelFallbackHost {
  return {
    getRouting: () => t.routing(),
    advanceRouting: () => Promise.resolve(false),
    readJournal: () => Promise.resolve({ items: [], submissions: [] }),
    setModel: () => Promise.resolve(true),
    sendRequest: () => Promise.resolve(true),
    note: () => Promise.resolve(),
    logRoute: () => Promise.resolve(),
    warn: () => undefined
  }
}
