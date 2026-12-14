// Watch wake-ups through the real chat host, store and journal: the operation id and envelope have
// to pass the host's own admission, which refused every wake-up the old `research-watch:` ids sent.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentJournalSubmissionKey } from '../../shared/agent-session-journal-item-key'
import { parseAgentSessionOperationTimestamp } from '../../shared/agent-session-host-authority'
import {
  researchRunWatchSchema,
  type ResearchRunWatch,
  type ResearchWatchEvent
} from '../../shared/research/research-run-watch'
import {
  createQueuedMessageTestRig,
  eventually,
  type QueuedMessageTestRig
} from '../native-chat/agent-session-wire/structured-agent-session-queued-message-rig.test-fixture'
import {
  HOST_TEST_NOW,
  HOST_TEST_SESSION as SESSION
} from '../native-chat/agent-session-wire/structured-agent-session-host-test-data'
import { setStructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-registry'
import { sendAgentTurn } from '../runtime/orchestration/send-agent-turn'
import type { ResearchWatchRuntime } from './research-run-watch-delivery'
import {
  deliverResearchWatchToChat,
  researchWatchGroupOperationId,
  researchWatchOperationId,
  researchWatchRefusalVerdict
} from './research-watch-chat-delivery'
import {
  deliverResearchWatchEvents,
  researchWatchNeedsDelivery
} from './research-watch-event-delivery'

const HOUR = 60 * 60_000
const NOW = new Date(HOST_TEST_NOW)

let rig: QueuedMessageTestRig
const notifications: { title: string; body?: string }[] = []

function watchRuntime(extra: Partial<ResearchWatchRuntime> = {}): ResearchWatchRuntime {
  const terminalOnly = (): never => {
    throw new Error('a chat-owned watch must not reach a terminal')
  }
  return {
    getTerminalAgentStatus: terminalOnly,
    waitForTerminal: terminalOnly,
    sendTerminalAgentPrompt: terminalOnly,
    resolveTerminalPane: terminalOnly,
    dispatchPluginNotification: async (input) => {
      notifications.push({ title: input.title, body: input.body })
      return { delivered: true }
    },
    ...extra
  }
}

function watchEvent(
  firedAgoMs: number,
  delivery: Partial<ResearchWatchEvent['delivery']> = {}
): ResearchWatchEvent {
  const firedAt = new Date(HOST_TEST_NOW - firedAgoMs).toISOString()
  return {
    condition: 'failed',
    implicit: false,
    firedAt,
    evidence: 'Run execution failed (exit 1) per aster-harness',
    runState: { execution: 'failed', executionSource: 'aster-harness', job: null, jobReason: null },
    lastMetrics: 'step 120 loss=2.31',
    notifiedAt: firedAt,
    delivery: {
      state: 'pending',
      attempts: 0,
      lastAttemptAt: null,
      deliveredAt: null,
      detail: null,
      ...delivery
    }
  }
}

function chatWatch(
  fired: ResearchWatchEvent[],
  overrides: Partial<ResearchRunWatch> = {}
): ResearchRunWatch {
  const at = fired[0]?.firedAt ?? NOW.toISOString()
  return researchRunWatchSchema.parse({
    kind: 'run',
    id: 'w-p0watch1',
    createdAt: at,
    conditions: ['failed'],
    notify: 'self',
    message: 'compare with the baseline',
    owner: { terminalHandle: null, paneKey: null, agentSessionId: SESSION },
    state: 'done',
    endedAt: at,
    logCursor: { offset: 0, size: null, mtimeMs: null },
    lastProgressAt: at,
    lastCheckedAt: null,
    lastError: null,
    fired,
    run: {
      targetId: null,
      hostLabel: 'alpha',
      projectPath: '/srv/project',
      experiment: 'lora-r16',
      runId: 'seed-42'
    },
    metricsCursor: { offset: 0, size: null, mtimeMs: null },
    lastMetrics: null,
    runState: null,
    ...overrides
  })
}

/** The text a send put into the transcript. */
async function transcriptText(clientMessageId: string): Promise<string | undefined> {
  const snapshot = await rig.host.journalSnapshot(SESSION)
  const item = snapshot.items.find(
    (entry) => entry.itemId === agentJournalSubmissionKey(clientMessageId)
  )
  const block = item?.body.kind === 'message' ? item.body.blocks[0] : undefined
  return block?.type === 'text' ? block.text : undefined
}

beforeEach(async () => {
  notifications.length = 0
  rig = await createQueuedMessageTestRig()
  setStructuredAgentSessionHost(rig.host)
})

afterEach(async () => {
  setStructuredAgentSessionHost(null)
  await rig.dispose()
})

describe('watch wake-ups through the real chat host', () => {
  it('shows the old operation id is refused by the host admission', async () => {
    const outcome = await sendAgentTurn({
      kind: 'structured-session',
      host: rig.host,
      sessionId: SESSION,
      callerKey: `trusted-local:research-watch:${SESSION}`,
      turn: {
        body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'wake' }] },
        operationId: 'research-watch:w-p0watch1:0',
        expectedRuntimeFence: 1,
        delivery: 'queue'
      }
    })
    expect(outcome).toMatchObject({
      kind: 'refused',
      refusal: { code: 'agent_session_operation_invalid' }
    })
    // Final, so the event fails at once instead of being retried for a day.
    expect(outcome.kind === 'refused' && researchWatchRefusalVerdict(outcome.refusal)).toBe(
      'failed'
    )
  })

  it('types a wake-up into an idle chat and records its operation id', async () => {
    const event = watchEvent(60_000)
    const watch = chatWatch([event])
    const operationId = researchWatchOperationId(watch.id, [0], Date.parse(event.firedAt))
    const delivering = deliverResearchWatchEvents(watchRuntime(), watch, NOW)
    await eventually(async () =>
      expect((await rig.submission(operationId))?.handedOverAt).toBeDefined()
    )
    await rig.settleAccepted(operationId, 'wake')

    const delivered = await delivering
    expect(delivered.fired[0].delivery).toMatchObject({
      state: 'delivered',
      attempts: 1,
      operationId,
      detail: 'sent'
    })
    const text = await transcriptText(operationId)
    expect(text).toContain('[Aster research watch w-p0watch1] Run lora-r16/seed-42 on alpha:')
    expect(text).toContain('- failed fired: Run execution failed (exit 1) per aster-harness')
    expect(text).toContain('Your note: compare with the baseline')
    expect(researchWatchNeedsDelivery(delivered, NOW)).toBe(false)
    expect(notifications).toEqual([])
  })

  it('queues a wake-up behind a running turn, and a retry of it replays instead of queueing twice', async () => {
    await rig.workingSend()
    const watch = chatWatch([watchEvent(60_000)])

    const first = await deliverResearchWatchEvents(watchRuntime(), watch, NOW)
    expect(first.fired[0].delivery).toMatchObject({
      state: 'delivered',
      detail: 'queued in the chat behind its running turn'
    })
    // A pass whose save was lost tries the same event again under the same id.
    const again = await deliverResearchWatchEvents(watchRuntime(), watch, new Date(+NOW + 15_000))
    expect(again.fired[0].delivery.operationId).toBe(first.fired[0].delivery.operationId)
    expect(again.fired[0].delivery.state).toBe('delivered')
    expect(await rig.drafts()).toHaveLength(1)
  })

  it('reads a changed message under an accepted id as already delivered', async () => {
    await rig.workingSend()
    const watch = chatWatch([watchEvent(60_000)])
    await deliverResearchWatchEvents(watchRuntime(), watch, NOW)

    const changed = { ...watch, message: 'a newer note changes the text' }
    const retried = await deliverResearchWatchEvents(watchRuntime(), changed, NOW)
    expect(retried.fired[0].delivery).toMatchObject({
      state: 'delivered',
      detail: 'the chat already took this wake-up'
    })
    expect(await rig.drafts()).toHaveLength(1)
  })

  it('fails a wake-up for a chat this host does not hold, and says so once', async () => {
    const watch = chatWatch([watchEvent(60_000)], {
      owner: { terminalHandle: null, paneKey: null, agentSessionId: 'session-gone' }
    })
    const failed = await deliverResearchWatchEvents(watchRuntime(), watch, NOW)
    expect(failed.fired[0].delivery).toMatchObject({ state: 'failed', attempts: 1 })
    expect(failed.fired[0].delivery.detail).toContain('the owner chat is gone')
    expect(notifications).toEqual([
      {
        title: 'Watch wake-up failed',
        body: expect.stringContaining('Run lora-r16/seed-42: failed: the owner chat is gone')
      }
    ])
    expect(researchWatchNeedsDelivery(failed, NOW)).toBe(false)
  })

  it('builds the chat host itself when orcad runs with no window attached', async () => {
    setStructuredAgentSessionHost(null)
    const ensureStructuredAgentSessionHost = vi.fn(async () => {
      setStructuredAgentSessionHost(rig.host)
    })
    await rig.workingSend()
    const delivered = await deliverResearchWatchEvents(
      watchRuntime({ ensureStructuredAgentSessionHost }),
      chatWatch([watchEvent(60_000)]),
      NOW
    )
    expect(ensureStructuredAgentSessionHost).toHaveBeenCalledOnce()
    expect(delivered.fired[0].delivery.state).toBe('delivered')
    expect(await rig.drafts()).toHaveLength(1)
  })

  it('keeps retrying while no chat host runs, and tells the person once after 30 minutes', async () => {
    setStructuredAgentSessionHost(null)
    const watch = chatWatch([watchEvent(10 * 60_000)])
    const early = await deliverResearchWatchEvents(watchRuntime(), watch, NOW)
    expect(early.fired[0].delivery).toMatchObject({
      state: 'pending',
      detail: 'the chat host is not running in this runtime'
    })
    expect(notifications).toEqual([])

    const later = new Date(+NOW + 25 * 60_000)
    const overdue = await deliverResearchWatchEvents(watchRuntime(), early, later)
    expect(overdue.fired[0].delivery).toMatchObject({
      state: 'pending',
      attempts: 2,
      operationId: early.fired[0].delivery.operationId,
      overdueNotifiedAt: later.toISOString()
    })
    expect(notifications.map(({ title }) => title)).toEqual(['Watch wake-up still waiting'])

    await deliverResearchWatchEvents(watchRuntime(), overdue, new Date(+later.getTime() + 15_000))
    expect(notifications).toHaveLength(1)
  })

  it('gives an event the old build left undelivered one try under a valid id after the update', async () => {
    await rig.workingSend()
    const refused = {
      attempts: 5_000,
      detail: 'the chat refused it (agent_session_operation_invalid)'
    }
    const watch = chatWatch([
      // Expired by the old build 6 hours ago: retried.
      watchEvent(30 * HOUR, { ...refused, state: 'expired' }),
      // Expired more than a day ago: left alone.
      watchEvent(50 * HOUR, { ...refused, state: 'expired' })
    ])
    expect(researchWatchNeedsDelivery(watch, NOW)).toBe(true)
    const recovered = await deliverResearchWatchEvents(watchRuntime(), watch, NOW)
    expect(recovered.fired[0].delivery).toMatchObject({
      state: 'delivered',
      attempts: 5_001,
      operationId: researchWatchOperationId(watch.id, [0], HOST_TEST_NOW)
    })
    expect(recovered.fired[1].delivery).toEqual(watch.fired[1].delivery)
    expect(researchWatchNeedsDelivery(recovered, NOW)).toBe(false)
    const [draft] = await rig.drafts()
    const queued = rig.host
      .collaboratorsForTests()
      .sessions.get(SESSION)
      ?.journal.queuedMessages.list()
      .find((row) => row.messageId === draft.messageId)
    const block = queued?.body.blocks[0]
    expect(block?.type === 'text' && block.text).toContain('(Late: this fired at')
    expect(notifications).toEqual([])
  })

  it('tries a recovered event only once when that try does not land', async () => {
    setStructuredAgentSessionHost(null)
    const watch = chatWatch([
      watchEvent(30 * HOUR, {
        state: 'pending',
        attempts: 12,
        detail: 'the chat refused it (agent_session_operation_invalid)'
      })
    ])
    const once = await deliverResearchWatchEvents(watchRuntime(), watch, NOW)
    expect(once.fired[0].delivery).toMatchObject({ state: 'expired', attempts: 13 })
    expect(once.fired[0].delivery.detail).toContain('retried once after an Aster update')
    expect(once.fired[0].delivery.operationId).toMatch(/^\d{13}-[0-9a-f]{32}$/)
    expect(researchWatchNeedsDelivery(once, new Date(+NOW + 15_000))).toBe(false)
    // An update burst stays in the watch list; no notification per old event.
    expect(notifications).toEqual([])
  })
})

describe('watch wake-up operation ids', () => {
  it('match the host shape, carry their stamp, and stay stable per batch', () => {
    const id = researchWatchOperationId('w-p0watch1', [0, 2], HOST_TEST_NOW)
    expect(id).toMatch(/^\d{13}-[0-9a-f]{32}$/)
    expect(parseAgentSessionOperationTimestamp(id)).toBe(HOST_TEST_NOW)
    expect(researchWatchOperationId('w-p0watch1', [0, 2], HOST_TEST_NOW)).toBe(id)
    expect(researchWatchOperationId('w-p0watch1', [0], HOST_TEST_NOW)).not.toBe(id)
    expect(researchWatchOperationId('w-other123', [0, 2], HOST_TEST_NOW)).not.toBe(id)
  })
})

describe('watch wake-up refusal verdicts', () => {
  it.each([
    [{ code: 'agent_session_operation_invalid' }, 'failed'],
    [{ code: 'agent_session_operation_expired' }, 'failed'],
    [{ code: 'structured_agent_session_unsupported' }, 'failed'],
    [{ code: 'agent_session_identity_required' }, 'failed'],
    [
      { code: 'agent_session_ownership_unknown', details: { reason: 'sessionNotAttached' } },
      'failed'
    ],
    [{ code: 'agent_session_ownership_unknown', details: { reason: 'noLiveOwner' } }, 'retry'],
    [{ code: 'agent_session_checkpoint_stale', details: { reason: 'fenceStale' } }, 'retry'],
    [{ code: 'agent_session_operation_capacity' }, 'retry'],
    [{ code: 'agent_session_operation_unknown' }, 'retry'],
    [{ code: 'execution_owner_reconciling' }, 'retry'],
    [{ code: 'agent_session_conflict', details: { reason: 'chatStarting' } }, 'retry'],
    [{ code: 'agent_session_owner_restart_failed' }, 'retry'],
    [{ code: 'agent_session_operation_conflict', details: { reason: 'handoffInFlight' } }, 'retry'],
    [
      { code: 'agent_session_operation_conflict', details: { reason: 'operationIdReused' } },
      'delivered'
    ]
  ] as const)('reads %o as %s', (refusal, verdict) => {
    expect(researchWatchRefusalVerdict(refusal)).toBe(verdict)
  })
})

describe('watch wake-ups meeting a busy chat', () => {
  const id = (n: number): string =>
    researchWatchGroupOperationId('chat:x', [`w-a:${n}`], HOST_TEST_NOW)

  it('steers into a running turn where the agent takes steering', async () => {
    await rig.workingSend()
    const delivered = await deliverResearchWatchToChat(
      undefined,
      SESSION,
      id(0),
      'job 4242 ended',
      'steer-or-hold'
    )
    expect(delivered).toMatchObject({ state: 'delivered', detail: 'steered into the running turn' })
    // Steered, not queued as a draft behind the turn.
    expect(await rig.drafts()).toHaveLength(0)
  })

  it('sends to an idle chat as a queued send, so a turn that starts meanwhile holds it', async () => {
    const delivered = await deliverResearchWatchToChat(
      undefined,
      SESSION,
      id(1),
      'job 4242 ended',
      'steer-or-hold'
    )
    expect(delivered.state).toBe('delivered')
    expect(delivered.state === 'delivered' && delivered.detail).not.toContain('steered')
  })

  it('keeps the legacy queue behind a running turn when asked for it', async () => {
    await rig.workingSend()
    const delivered = await deliverResearchWatchToChat(
      undefined,
      SESSION,
      id(2),
      'job 4242 ended',
      'queue'
    )
    expect(delivered).toMatchObject({
      state: 'delivered',
      detail: 'queued in the chat behind its running turn'
    })
    expect(await rig.drafts()).toHaveLength(1)
  })
})
