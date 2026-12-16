// A chat whose tab was closed while it waited on jobs: its wake-ups wait for the person instead of
// failing, as one notice and one inbox item per chat, and a chat that takes over hears first what
// the closed one promised.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AgentJournalRenderItem } from '../../shared/agent-session-journal-types'
import type { ResearchWatch } from '../../shared/research/research-run-watch'
import {
  RESEARCH_WATCH_CLOSED_OWNER_LEGACY_DETAIL,
  RESEARCH_WATCH_PARKED_DETAIL
} from '../../shared/research/research-watch-parked'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from '../native-chat/agent-session-wire/structured-agent-session-queued-message-rig.test-fixture'
import { HOST_TEST_SESSION as SESSION } from '../native-chat/agent-session-wire/structured-agent-session-host-test-data'
import { setStructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-registry'
import { parkedWatchInboxItems, watchInboxItems } from './attention/research-inbox-host'
import type { ResearchWatchRuntime } from './research-run-watch-delivery'
import { deliverResearchWatches } from './research-watch-batch-delivery'
import { researchWatchNeedsDelivery } from './research-watch-event-delivery'
import {
  lastResearchChatAnswer,
  researchWatchOwnerDisplayName,
  trimResearchHandoverMessage
} from './research-watch-owner-chat'
import { takeOverResearchWatches } from './research-watch-owner-decision'
import { parkClosedOwnerWatchFailures } from './research-watch-parked-migration'
import {
  at,
  chatJobWatch,
  chatOwner,
  DAY,
  MIN,
  PARKED_NOW,
  PROJECT,
  sweepOf,
  watchEvent
} from './research-watch-parked.test-support'

const CLOSED = 'session-closed1'
const PARKED_TITLE = 'Results waiting: the chat was closed'
const TARGET = { worktreeId: 'repo-1::/srv/lab/project', projectName: 'project' }

const prompts: string[] = []
const notifications: { title: string; body?: string }[] = []

const runtime: ResearchWatchRuntime = {
  getTerminalAgentStatus: async () => ({ isRunningAgent: true, status: 'idle' }),
  waitForTerminal: async () => ({ satisfied: true }),
  sendTerminalAgentPrompt: async (_handle, text, options) => {
    await options.beforeWrite?.('pty-1')
    prompts.push(text)
    return { accepted: true }
  },
  resolveTerminalPane: () => ({ handle: 'term_1' }),
  dispatchPluginNotification: async ({ title, body }) => {
    notifications.push({ title, body })
    return { delivered: true }
  }
}

function parkedNotices(): number {
  return notifications.filter(({ title }) => title === PARKED_TITLE).length
}

async function deliver(watches: ResearchWatch[], now: Date = PARKED_NOW): Promise<ResearchWatch[]> {
  return (await deliverResearchWatches(runtime, watches, now, { mode: 'batch' })).watches
}

function states(watches: readonly ResearchWatch[]): string[] {
  return watches.flatMap((watch) => watch.fired.map((event) => event.delivery.state))
}

beforeEach(() => {
  prompts.length = 0
  notifications.length = 0
})

describe('wake-ups of a chat whose tab was closed', () => {
  let rig: QueuedMessageTestRig

  beforeEach(async () => {
    rig = await createQueuedMessageTestRig()
    setStructuredAgentSessionHost(rig.host)
    await rig.store.setSessionTabVisibility(SESSION, false)
  })

  afterEach(async () => {
    setStructuredAgentSessionHost(null)
    await rig.dispose()
  })

  it('parks a wake-up instead of failing it, sends nothing, and tells the person once', async () => {
    const watch = chatJobWatch({
      jobId: '1590',
      owner: chatOwner(SESSION),
      fired: [watchEvent({ firedMs: -MIN })]
    })
    const [parked] = await deliver([watch])
    expect(parked.fired[0].delivery).toMatchObject({
      state: 'parked',
      detail: RESEARCH_WATCH_PARKED_DETAIL,
      parked: { reason: 'owner-closed', at: PARKED_NOW.toISOString() }
    })
    expect(parked.fired[0].delivery.parked?.notifiedAt).toBe(PARKED_NOW.toISOString())
    expect(await rig.drafts()).toEqual([])
    expect(notifications.map(({ title }) => title)).toEqual([PARKED_TITLE])
    expect(notifications[0].body).toContain('Results of 1 job could not reach its chat')
    // Told and parked: nothing more for a pass to do until the person decides.
    expect(researchWatchNeedsDelivery(parked, PARKED_NOW)).toBe(false)
  })

  it('makes one notice and one inbox item for every sweep and job of the closed chat', async () => {
    const first = sweepOf('s-ablation1', 3)
    const second = sweepOf('s-ablation2', 2)
    const owner = chatOwner(SESSION)
    const inSweep = () => [watchEvent({ firedMs: -5 * MIN, state: 'in-sweep' })]
    const watches = [
      ...['1501', '1502', '1503'].map((jobId) =>
        chatJobWatch({ jobId, owner, sweep: first, fired: inSweep() })
      ),
      ...['1601', '1602'].map((jobId) =>
        chatJobWatch({ jobId, owner, sweep: second, fired: inSweep() })
      ),
      chatJobWatch({ jobId: '1700', owner, fired: [watchEvent({ firedMs: -2 * MIN })] })
    ]
    const parked = await deliver(watches)
    expect(states(parked)).toEqual(Array(6).fill('parked'))
    expect(parkedNotices()).toBe(1)
    expect(await rig.drafts()).toEqual([])

    // Another job of the same chat ends ten minutes later: it joins quietly.
    const later = new Date(PARKED_NOW.getTime() + 10 * MIN)
    const more = chatJobWatch({
      jobId: '1701',
      owner,
      fired: [watchEvent({ firedMs: 9 * MIN })]
    })
    const after = await deliver([...parked, more], later)
    expect(states(after)).toEqual(Array(7).fill('parked'))
    expect(parkedNotices()).toBe(1)

    // A job watched twice by the chat (before reuse existed) still counts as one job.
    const twice = chatJobWatch({
      jobId: '1701',
      owner,
      fired: [watchEvent({ firedMs: 9 * MIN, state: 'parked' })]
    })
    const counted = parkedWatchInboxItems(
      [...after, { ...twice, id: 'w-job1701b' }],
      [PROJECT],
      TARGET,
      () => null
    )
    expect(counted[0]?.ref).toMatchObject({ jobs: 7 })

    const items = parkedWatchInboxItems(after, [PROJECT], TARGET, (id) =>
      id === SESSION ? 'Method section from merged code' : null
    )
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      kind: 'watch-parked',
      id: `watch-parked:${TARGET.worktreeId}:${SESSION}`,
      ref: { owner: SESSION, chat: 'Method section from merged code', jobs: 7, runs: 0 },
      decideMethod: 'researchRun.watchParked',
      at: later.toISOString()
    })
    // Watches of another project are not this project's item.
    expect(parkedWatchInboxItems(after, ['/srv/lab/other'], TARGET, () => null)).toEqual([])
  })

  it('still fails a wake-up whose chat is gone, as before', async () => {
    const watch = chatJobWatch({
      jobId: '1800',
      owner: chatOwner('session-gone1'),
      fired: [watchEvent({ firedMs: -MIN })]
    })
    const [failed] = await deliver([watch])
    expect(failed.fired[0].delivery.state).toBe('failed')
    expect(failed.fired[0].delivery.detail).toContain('the owner chat is gone')
    expect(parkedNotices()).toBe(0)
  })
})

describe('a parked wake-up over time', () => {
  it('becomes history after seven days, without another notice', async () => {
    const watch = chatJobWatch({
      jobId: '1590',
      owner: chatOwner(CLOSED),
      fired: [
        watchEvent({ firedMs: -8 * DAY, state: 'parked', parkedMs: -8 * DAY, notifiedMs: -8 * DAY })
      ]
    })
    expect(researchWatchNeedsDelivery(watch, PARKED_NOW)).toBe(true)
    const [expired] = await deliver([watch])
    expect(expired.fired[0].delivery).toMatchObject({
      state: 'expired',
      parked: { reason: 'owner-closed' }
    })
    expect(expired.fired[0].delivery.detail).toContain('stayed closed for 7 days')
    expect(notifications).toEqual([])
    // History the person already heard of: no per-job "could not wake" item for it either.
    expect(parkedWatchInboxItems([expired], [PROJECT], TARGET, () => null)).toEqual([])
    expect(watchInboxItems([expired], [PROJECT], TARGET, PARKED_NOW)).toEqual([])
  })
})

describe('wake-ups an older build failed because the chat was closed', () => {
  const legacy = (firedMs: number) =>
    watchEvent({ firedMs, state: 'failed', detail: RESEARCH_WATCH_CLOSED_OWNER_LEGACY_DETAIL })

  it('parks those of the last three days once, and leaves the rest', () => {
    const document = {
      schemaVersion: 1 as const,
      revision: 4,
      watches: [
        chatJobWatch({ jobId: '1501', owner: chatOwner(CLOSED), fired: [legacy(-DAY)] }),
        chatJobWatch({ jobId: '1502', owner: chatOwner(CLOSED), fired: [legacy(-4 * DAY)] }),
        chatJobWatch({
          jobId: '1503',
          owner: chatOwner(CLOSED),
          fired: [watchEvent({ state: 'failed', detail: 'the chat refused it' })]
        }),
        chatJobWatch({
          jobId: '1504',
          owner: { terminalHandle: 'term_1', paneKey: null, agentSessionId: null },
          fired: [legacy(-DAY)]
        })
      ]
    }
    const once = parkClosedOwnerWatchFailures(document, PARKED_NOW)
    expect(once.parked).toBe(1)
    expect(states(once.document.watches)).toEqual(['parked', 'failed', 'failed', 'failed'])
    expect(once.document.watches[0].fired[0].delivery).toMatchObject({
      detail: RESEARCH_WATCH_PARKED_DETAIL,
      parked: { reason: 'owner-closed', at: PARKED_NOW.toISOString(), notifiedAt: null }
    })
    const twice = parkClosedOwnerWatchFailures(once.document, new Date(PARKED_NOW.getTime() + MIN))
    expect(twice.parked).toBe(0)
    expect(twice.document).toBe(once.document)
  })
})

describe("the closed chat's name in what its successor reads", () => {
  let rig: QueuedMessageTestRig

  beforeEach(async () => {
    rig = await createQueuedMessageTestRig()
    setStructuredAgentSessionHost(rig.host)
    await rig.store.setConversationName(SESSION, 'Run the seed sweep and then…')
  })

  afterEach(async () => {
    setStructuredAgentSessionHost(null)
    await rig.dispose()
  })

  it("is the person's own name when their app sent one, else the host's record", () => {
    expect(researchWatchOwnerDisplayName(SESSION, 'Seed sweep')).toBe('Seed sweep')
    expect(researchWatchOwnerDisplayName(SESSION, '  Seed\n sweep  ')).toBe('Seed sweep')
    expect(researchWatchOwnerDisplayName(SESSION, '   ')).toBe('Run the seed sweep and then…')
    expect(researchWatchOwnerDisplayName(SESSION)).toBe('Run the seed sweep and then…')
    expect(researchWatchOwnerDisplayName(SESSION, 'x'.repeat(500))).toHaveLength(200)
  })
})

describe('another chat taking over a closed chat', () => {
  const handover = {
    fromSessionId: CLOSED,
    fromChat: 'Method section from merged code',
    lastMessage: 'When the 15 scoring jobs finish I will fill the ablation table in Section 4.',
    at: at(0)
  }
  const inProject = (watch: ResearchWatch): boolean =>
    watch.kind === 'job' && watch.job.workDir === PROJECT

  it('moves its parked results, its running watches and whole sweeps, and nothing else', () => {
    const closed = chatOwner(CLOSED)
    const running = sweepOf('s-running1', 2)
    const done = sweepOf('s-done0001', 2)
    const watches = [
      ...['1501', '1502'].map((jobId) =>
        chatJobWatch({
          jobId,
          owner: closed,
          sweep: done,
          fired: [watchEvent({ state: 'parked' })]
        })
      ),
      chatJobWatch({ jobId: '1601', owner: closed, sweep: running, running: true }),
      chatJobWatch({
        jobId: '1602',
        owner: closed,
        sweep: running,
        fired: [watchEvent({ state: 'in-sweep' })]
      }),
      chatJobWatch({ jobId: '1700', owner: closed, running: true }),
      // History of the closed chat, another project's watch, and another chat's watch stay put.
      chatJobWatch({ jobId: '1400', owner: closed, fired: [watchEvent({ state: 'delivered' })] }),
      chatJobWatch({ jobId: '1900', owner: closed, running: true, workDir: '/srv/lab/other' }),
      chatJobWatch({ jobId: '2000', owner: chatOwner('session-other1'), running: true })
    ]
    const taken = takeOverResearchWatches(watches, {
      owner: CLOSED,
      inProject,
      to: SESSION,
      handover
    })
    expect(taken).toMatchObject({ moved: 5, released: 2 })
    expect(taken.watches.map((watch) => watch.owner?.agentSessionId)).toEqual([
      SESSION,
      SESSION,
      SESSION,
      SESSION,
      SESSION,
      CLOSED,
      CLOSED,
      'session-other1'
    ])
    expect(taken.watches[0].fired[0].delivery).toMatchObject({
      state: 'pending',
      released: true,
      personReleased: true,
      parked: null
    })
    expect(taken.watches[3].fired[0].delivery.state).toBe('in-sweep')
    expect(taken.watches.filter((watch) => watch.handover)).toHaveLength(1)
    expect(taken.watches[0].handover).toEqual(handover)
  })

  it('starts the next wake-up with the closed chat and its last message, once', async () => {
    const terminal = { terminalHandle: 'term_1', paneKey: null, agentSessionId: null }
    const moved = {
      ...chatJobWatch({
        jobId: '1501',
        owner: terminal,
        fired: [watchEvent({ firedMs: -MIN, state: 'pending' })]
      }),
      handover
    }
    const [sent] = await deliver([moved])
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toMatch(
      /^\[Aster\] This chat took over the watches of the chat “Method section from merged code” \(session session-closed1\)/
    )
    expect(prompts[0]).toContain(
      '> When the 15 scoring jobs finish I will fill the ablation table in Section 4.'
    )
    expect(prompts[0]).toContain('SLURM job 1501 (score-1501)')
    expect(sent.handover).toBeNull()

    const next = {
      ...sent,
      fired: [...sent.fired, watchEvent({ firedMs: 0, state: 'pending' })]
    }
    await deliver([next], new Date(PARKED_NOW.getTime() + 2 * MIN))
    expect(prompts).toHaveLength(2)
    expect(prompts[1]).not.toContain('took over')
  })
})

describe('what the person sent with wake-ups off (“Only notify me”)', () => {
  const terminal = { terminalHandle: 'term_1', paneKey: null, agentSessionId: null }
  function sentByPerson() {
    const event = watchEvent({ firedMs: -MIN, state: 'pending' })
    return { ...event, delivery: { ...event.delivery, released: true, personReleased: true } }
  }
  async function notifyMode(watches: ResearchWatch[]): Promise<ResearchWatch[]> {
    return (await deliverResearchWatches(runtime, watches, PARKED_NOW, { mode: 'notify' })).watches
  }

  it('sends what a Reopen or Takeover released, and still skips the rest', async () => {
    const released = chatJobWatch({ jobId: '1501', owner: terminal, fired: [sentByPerson()] })
    const ordinary = chatJobWatch({
      jobId: '1502',
      owner: terminal,
      fired: [watchEvent({ firedMs: -MIN, state: 'pending' })]
    })
    const after = await notifyMode([released, ordinary])
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('SLURM job 1501 (score-1501)')
    expect(prompts[0]).not.toContain('1502')
    expect(states(after)).toEqual(['delivered', 'skipped'])
  })

  it('sends a released sweep as its one wake-up', async () => {
    const sweep = sweepOf('s-ablation1', 2)
    const members = ['1601', '1602'].map((jobId) =>
      chatJobWatch({ jobId, owner: terminal, sweep, fired: [sentByPerson()] })
    )
    const after = await notifyMode(members)
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('[Aster research watch sweep s-ablation1] all 2 ended:')
    expect(states(after)).toEqual(['delivered', 'delivered'])
  })
})

describe('the closed chat’s last answer', () => {
  function message(
    role: 'user' | 'assistant',
    text: string,
    sequence: number
  ): AgentJournalRenderItem {
    return {
      itemId: `item-${sequence}`,
      revision: 1,
      sequence,
      observedAt: sequence,
      body: { kind: 'message', role, blocks: [{ type: 'text', text }] }
    }
  }

  it('reads past the queued wake-ups that came after it', () => {
    const items = [
      message('user', 'Write the method section from the merged code.', 1),
      message('assistant', 'Drafted. I will fill the ablation table when the jobs finish.', 2),
      message('user', '[Aster job watch w-job1590] SLURM job 1590: COMPLETED', 3),
      message('user', '[Aster job watch w-job1591] SLURM job 1591: COMPLETED', 4)
    ]
    expect(lastResearchChatAnswer(items)).toBe(
      'Drafted. I will fill the ablation table when the jobs finish.'
    )
    expect(lastResearchChatAnswer([message('user', 'hello', 1)])).toBe('')
  })

  it('is cut near 600 characters at a word', () => {
    const long = Array.from({ length: 200 }, (_, index) => `word${index}`).join(' ')
    const cut = trimResearchHandoverMessage(long)
    expect(cut.length).toBeLessThanOrEqual(600)
    expect(cut.endsWith('…')).toBe(true)
    // A whole word before the ellipsis, never half of one.
    expect(long).toContain(`${cut.slice(0, -1)} `)
    expect(trimResearchHandoverMessage('short  and\nflat')).toBe('short and flat')
  })
})
