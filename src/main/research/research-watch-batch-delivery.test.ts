import { beforeEach, describe, expect, it } from 'vitest'
import {
  researchJobWatchSchema,
  type ResearchJobWatch,
  type ResearchWatch,
  type ResearchWatchEvent,
  type ResearchWatchSweep
} from '../../shared/research/research-run-watch'
import { initialResearchWatchDelivery } from '../../shared/research/research-watch-event-delivery-state'
import type { ResearchWatchRuntime } from './research-run-watch-delivery'
import {
  deliverResearchWatches,
  releaseHeldResearchWatchEvents,
  triggeredResearchSweepWatchIds,
  type ResearchWatchBatchOptions
} from './research-watch-batch-delivery'

const NOW = new Date('2026-12-14T10:00:00.000Z')
const MIN = 60_000
const OWNER = { terminalHandle: 'term_1', paneKey: null, agentSessionId: null }

const prompts: string[] = []
const notifications: { title: string; body?: string }[] = []
let agentStatus: 'idle' | 'working' = 'idle'

const runtime: ResearchWatchRuntime = {
  getTerminalAgentStatus: async () => ({ isRunningAgent: true, status: agentStatus }),
  waitForTerminal: async () => ({ satisfied: agentStatus === 'idle' }),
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

beforeEach(() => {
  prompts.length = 0
  notifications.length = 0
  agentStatus = 'idle'
})

function at(offsetMs: number): string {
  return new Date(NOW.getTime() + offsetMs).toISOString()
}

type EventOptions = {
  firedMs?: number
  condition?: string
  state?: ResearchWatchEvent['delivery']['state']
  deliveredMs?: number
  operationId?: string
  released?: boolean
}

function event(options: EventOptions = {}): ResearchWatchEvent {
  const firedAt = at(options.firedMs ?? -MIN)
  const state = options.state ?? 'pending'
  return {
    condition: options.condition ?? 'exit',
    implicit: true,
    firedAt,
    evidence: 'SLURM job ended',
    runState: { execution: null, executionSource: 'slurm', job: null, jobReason: null },
    lastMetrics: null,
    notifiedAt: firedAt,
    delivery: {
      state,
      attempts: state === 'delivered' ? 1 : 0,
      lastAttemptAt: null,
      deliveredAt: options.deliveredMs === undefined ? null : at(options.deliveredMs),
      detail: null,
      ...(options.operationId ? { operationId: options.operationId } : {}),
      ...(options.released ? { released: true } : {})
    }
  }
}

type WatchOptions = {
  jobId: string
  fired?: ResearchWatchEvent[]
  /** `ended` closes the watch with a COMPLETED job; `failed` with FAILED; none keeps it running. */
  end?: 'ended' | 'failed'
  sweep?: ResearchWatchSweep
  owner?: typeof OWNER | null
  logTail?: string[]
}

function jobWatch(options: WatchOptions): ResearchJobWatch {
  const failed = options.end === 'failed'
  return researchJobWatchSchema.parse({
    kind: 'job',
    id: `w-job${options.jobId.padStart(3, '0')}`,
    createdAt: at(-30 * MIN),
    conditions: ['exit'],
    notify: 'self',
    message: null,
    owner: options.owner === undefined ? OWNER : options.owner,
    state: options.end ? 'done' : 'active',
    endedAt: options.end ? at(-MIN) : null,
    ...(options.sweep ? { sweep: options.sweep } : {}),
    logCursor: { offset: 0, size: null, mtimeMs: null },
    lastProgressAt: at(-MIN),
    lastCheckedAt: null,
    lastError: null,
    fired: options.fired ?? [],
    job: {
      targetId: null,
      hostLabel: null,
      jobId: options.jobId,
      name: `train-${options.jobId}`,
      stdoutPath: null,
      workDir: null
    },
    jobState: options.end
      ? {
          state: failed ? 'failed' : 'completed',
          rawState: failed ? 'FAILED' : 'COMPLETED',
          reason: null,
          exitCode: failed ? 1 : 0,
          signal: null,
          startedAt: null,
          endedAt: null,
          elapsed: '00:10:00'
        }
      : {
          state: 'running',
          rawState: 'RUNNING',
          reason: null,
          exitCode: null,
          signal: null,
          startedAt: null,
          endedAt: null,
          elapsed: '00:05:00'
        },
    logTail: options.logTail ?? []
  })
}

function states(watch: ResearchWatch): string[] {
  return watch.fired.map((entry) => entry.delivery.state)
}

async function deliver(
  watches: ResearchWatch[],
  options: Partial<ResearchWatchBatchOptions> = {},
  now: Date = NOW
): Promise<ResearchWatch[]> {
  return (await deliverResearchWatches(runtime, watches, now, { mode: 'batch', ...options }))
    .watches
}

describe('batch wake-ups', () => {
  it('holds an event for the window while another watch of the chat may still add to it', async () => {
    const ended = jobWatch({ jobId: '1', end: 'ended', fired: [event({ firedMs: -MIN })] })
    const still = jobWatch({ jobId: '2' })
    const held = await deliver([ended, still])
    expect(prompts).toEqual([])
    expect(held[0].fired[0].delivery).toMatchObject({ state: 'pending', waitingFor: 'window' })
  })

  it('wakes once with every event that fired within the window', async () => {
    const first = jobWatch({ jobId: '1', end: 'ended', fired: [event({ firedMs: -3 * MIN })] })
    const second = jobWatch({ jobId: '2', end: 'failed', fired: [event({ firedMs: -MIN })] })
    const third = jobWatch({ jobId: '3' })
    const sent = await deliver([first, second, third])
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('[Aster research watch] 2 updates:')
    expect(prompts[0]).toContain('SLURM job 1 (train-1)')
    expect(prompts[0]).toContain('SLURM job 2 (train-2)')
    expect(states(sent[0])).toEqual(['delivered'])
    expect(states(sent[1])).toEqual(['delivered'])
    expect(sent[0].fired[0].delivery.operationId).toBe(sent[1].fired[0].delivery.operationId)
  })

  it('does not wait when no other watch of the chat is left, and reads as a single watch does', async () => {
    const only = jobWatch({ jobId: '1', end: 'ended', fired: [event({ firedMs: -5_000 })] })
    const sent = await deliver([only])
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toMatch(/^\[Aster job watch w-job001\] SLURM job 1 \(train-1\)/)
    expect(states(sent[0])).toEqual(['delivered'])
  })

  it('keeps events from different chats apart', async () => {
    const other = { terminalHandle: 'term_2', paneKey: null, agentSessionId: null }
    const a = jobWatch({ jobId: '1', end: 'ended', fired: [event()] })
    const b = jobWatch({ jobId: '2', end: 'ended', fired: [event()], owner: other })
    await deliver([a, b])
    expect(prompts).toHaveLength(2)
  })

  it('merges events that arrive while a wake-up waits for a busy agent into one message', async () => {
    agentStatus = 'working'
    const first = jobWatch({ jobId: '1', end: 'ended', fired: [event({ firedMs: -10 * MIN })] })
    const tried = await deliver([first])
    expect(prompts).toEqual([])
    expect(tried[0].fired[0].delivery.state).toBe('pending')
    expect(tried[0].fired[0].delivery.detail).toContain('mid-turn')

    // A second watch ends while the first is still waiting; the agent then goes idle.
    const second = jobWatch({ jobId: '2', end: 'failed', fired: [event({ firedMs: -2 * MIN })] })
    agentStatus = 'idle'
    const sent = await deliver([tried[0], second], {}, new Date(NOW.getTime() + 15_000))
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('SLURM job 1 (train-1)')
    expect(prompts[0]).toContain('SLURM job 2 (train-2)')
    expect(states(sent[0])).toEqual(['delivered'])
    expect(states(sent[1])).toEqual(['delivered'])
  })

  it('limits wake-ups per chat per hour and sends the extra events in the next one', async () => {
    const earlier = [10, 20, 30, 40].map((minutesAgo) =>
      jobWatch({
        jobId: `9${minutesAgo}`,
        end: 'ended',
        fired: [
          event({
            firedMs: -minutesAgo * MIN,
            state: 'delivered',
            deliveredMs: -minutesAgo * MIN,
            operationId: `op-${minutesAgo}`
          })
        ]
      })
    )
    const late = jobWatch({ jobId: '1', end: 'ended', fired: [event({ firedMs: -5 * MIN })] })
    const limited = await deliver([...earlier, late])
    expect(prompts).toEqual([])
    expect(limited[4].fired[0].delivery).toMatchObject({ state: 'pending', waitingFor: 'rate' })
    expect(limited[4].fired[0].delivery.detail).toContain('limit')

    // A newer event joins it, and once an hour has passed since the oldest wake-up they go out together.
    const newer = jobWatch({ jobId: '2', end: 'failed', fired: [event({ firedMs: 30 * MIN })] })
    const sent = await deliver(
      [...earlier, limited[4], newer],
      {},
      new Date(NOW.getTime() + 55 * MIN)
    )
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('SLURM job 1')
    expect(prompts[0]).toContain('SLURM job 2')
    expect(states(sent[4])).toEqual(['delivered'])
  })

  it('does not leave a rate-limit wait to trouble the person as overdue', async () => {
    const earlier = [5, 15, 25, 35].map((minutesAgo) =>
      jobWatch({
        jobId: `8${minutesAgo}`,
        end: 'ended',
        fired: [
          event({
            firedMs: -minutesAgo * MIN,
            state: 'delivered',
            deliveredMs: -minutesAgo * MIN,
            operationId: `op-${minutesAgo}`
          })
        ]
      })
    )
    const waiting = jobWatch({ jobId: '1', end: 'ended', fired: [event({ firedMs: -45 * MIN })] })
    await deliver([...earlier, waiting])
    expect(prompts).toEqual([])
    expect(notifications.map(({ title }) => title)).not.toContain('Watch wake-up still waiting')
  })

  it('wakes right away in immediate mode, one message per watch', async () => {
    const a = jobWatch({ jobId: '1', end: 'ended', fired: [event()] })
    const b = jobWatch({ jobId: '2', end: 'ended', fired: [event()] })
    const c = jobWatch({ jobId: '3' })
    await deliver([a, b, c], { mode: 'immediate' })
    expect(prompts).toHaveLength(2)
  })

  it('only notifies in notify mode and marks the events skipped', async () => {
    const a = jobWatch({
      jobId: '1',
      end: 'ended',
      fired: [{ ...event(), notifiedAt: null }]
    })
    const sent = await deliver([a], { mode: 'notify' })
    expect(prompts).toEqual([])
    expect(states(sent[0])).toEqual(['skipped'])
    expect(notifications).toHaveLength(1)
  })

  it('sends one notification for a burst of events instead of one each', async () => {
    const many = [1, 2, 3, 4, 5].map((n) =>
      jobWatch({ jobId: String(n), end: 'ended', fired: [{ ...event(), notifiedAt: null }] })
    )
    await deliver([...many, jobWatch({ jobId: '9' })])
    expect(notifications).toHaveLength(1)
    expect(notifications[0].title).toBe('5 watch events')
  })
})

describe('sweeps', () => {
  const sweep = (until: ResearchWatchSweep['until'], size = 3): ResearchWatchSweep => ({
    id: 's-sweep01',
    until,
    size
  })
  const member = (
    jobId: string,
    end: 'ended' | 'failed' | undefined,
    swept: ResearchWatchSweep,
    logTail: string[] = []
  ): ResearchJobWatch =>
    jobWatch({
      jobId,
      end,
      sweep: swept,
      logTail,
      fired: end ? [event({ state: 'in-sweep' })] : []
    })

  it('waits for every member on all-exit, then wakes once with all of them', async () => {
    const s = sweep(['all-exit'])
    const early = await deliver([
      member('1', 'ended', s),
      member('2', 'ended', s),
      member('3', undefined, s)
    ])
    expect(prompts).toEqual([])
    expect(early.map((watch) => states(watch))).toEqual([['in-sweep'], ['in-sweep'], []])

    const done = await deliver([
      member('1', 'ended', s),
      member('2', 'failed', s, ['loading', 'Traceback (most recent call last):']),
      member('3', 'ended', s)
    ])
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('[Aster research watch sweep s-sweep01] all 3 ended:')
    expect(prompts[0]).toContain('- SLURM job 1 (train-1): COMPLETED, exit 0, elapsed 00:10:00')
    expect(prompts[0]).toContain('- SLURM job 2 (train-2): FAILED, exit 1, elapsed 00:10:00')
    expect(prompts[0]).toContain('    Traceback (most recent call last):')
    expect(done.map((watch) => states(watch))).toEqual([
      ['delivered'],
      ['delivered'],
      ['delivered']
    ])
    // Delivered once: a later pass sends nothing more.
    await deliver(done)
    expect(prompts).toHaveLength(1)
  })

  it('wakes on the first end for any-exit and closes the members still running', async () => {
    const s = sweep(['any-exit'])
    const result = await deliverResearchWatches(
      runtime,
      [member('1', 'ended', s), member('2', undefined, s), member('3', undefined, s)],
      NOW,
      { mode: 'batch' }
    )
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('1 of 3 ended:')
    expect(prompts[0]).toContain('- SLURM job 2 (train-2): still running')
    expect(prompts[0]).toContain('2 still running. This sweep is closed')
    expect(result.watches.map((watch) => watch.state)).toEqual(['done', 'cancelled', 'cancelled'])
    expect(result.cancelledIds).toEqual(['w-job002', 'w-job003'])
  })

  it('wakes on the first failure for any-failed, not on a clean end', async () => {
    const s = sweep(['any-failed'])
    await deliver([member('1', 'ended', s), member('2', undefined, s), member('3', undefined, s)])
    expect(prompts).toEqual([])
    await deliver([member('1', 'ended', s), member('2', 'failed', s), member('3', undefined, s)])
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('one failed')
  })

  it('wakes past the batch window and the hourly limit', async () => {
    const s = sweep(['all-exit'], 2)
    const earlier = [5, 15, 25, 35].map((minutesAgo) =>
      jobWatch({
        jobId: `7${minutesAgo}`,
        end: 'ended',
        fired: [
          event({
            firedMs: -minutesAgo * MIN,
            state: 'delivered',
            deliveredMs: -minutesAgo * MIN,
            operationId: `op-${minutesAgo}`
          })
        ]
      })
    )
    await deliver([...earlier, member('1', 'ended', s), member('2', 'ended', s)])
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('sweep s-sweep01')
  })

  it('names the sweeps whose condition holds, so the service treats their members as due', () => {
    const s = sweep(['all-exit'], 2)
    expect([
      ...triggeredResearchSweepWatchIds([member('1', 'ended', s), member('2', undefined, s)])
    ]).toEqual([])
    expect(
      [...triggeredResearchSweepWatchIds([member('1', 'ended', s), member('2', 'ended', s)])].sort()
    ).toEqual(['w-job001', 'w-job002'])
  })

  it('only notifies in notify mode', async () => {
    const s = sweep(['any-exit'], 2)
    const result = await deliverResearchWatches(
      runtime,
      [member('1', 'ended', s), member('2', undefined, s)],
      NOW,
      { mode: 'notify' }
    )
    expect(prompts).toEqual([])
    expect(notifications[0].title).toContain('Sweep s-sweep01')
    expect(states(result.watches[0])).toEqual(['skipped'])
  })
})

describe('catching up after downtime', () => {
  it('starts an event of a pass after downtime as held, a normal pass as pending', () => {
    const watch = { notify: 'self', owner: OWNER } as const
    expect(initialResearchWatchDelivery(watch, { catchUp: true }).state).toBe('held')
    expect(initialResearchWatchDelivery(watch).state).toBe('pending')
    expect(
      initialResearchWatchDelivery({ ...watch, notify: 'none' }, { catchUp: true }).state
    ).toBe('no-owner')
    expect(
      initialResearchWatchDelivery(
        { ...watch, sweep: { id: 's-sweep01', until: ['all-exit'], size: 2 } },
        { catchUp: true }
      ).state
    ).toBe('in-sweep')
  })

  it('never wakes an agent for held events, notifies the person once, and wakes on request', async () => {
    const held = (jobId: string) =>
      jobWatch({
        jobId,
        end: 'ended',
        fired: [{ ...event({ state: 'held' }), notifiedAt: null }]
      })
    const watches = [held('1'), held('2'), held('3'), held('4')]
    const first = await deliver(watches)
    expect(prompts).toEqual([])
    expect(notifications).toHaveLength(1)
    expect(notifications[0].title).toBe('Watch events held while Aster was away')
    expect(notifications[0].body).toContain('research watch wake --all')
    expect(first.map((watch) => states(watch))).toEqual([['held'], ['held'], ['held'], ['held']])

    // Later passes stay quiet.
    await deliver(first)
    expect(prompts).toEqual([])
    expect(notifications).toHaveLength(1)

    const woken = releaseHeldResearchWatchEvents(first, { id: 'w-job002' })
    expect(woken.released).toBe(1)
    const rest = releaseHeldResearchWatchEvents(woken.watches, { all: true })
    expect(rest.released).toBe(3)
    const sent = await deliver(rest.watches)
    // One message for all four, though other watches of the chat are still waiting nowhere.
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('[Aster research watch] 4 updates:')
    expect(sent.map((watch) => states(watch))).toEqual([
      ['delivered'],
      ['delivered'],
      ['delivered'],
      ['delivered']
    ])
  })

  it('wakes past the window and limit for what the person released', async () => {
    const waiting = jobWatch({ jobId: '1', end: 'ended', fired: [event({ state: 'held' })] })
    const still = jobWatch({ jobId: '2' })
    const { watches } = releaseHeldResearchWatchEvents([waiting, still], { id: 'w-job001' })
    await deliver(watches)
    expect(prompts).toHaveLength(1)
  })

  it('releases a sweep by its id and sends it as one sweep message', async () => {
    const s: ResearchWatchSweep = { id: 's-sweep02', until: ['all-exit'], size: 2 }
    const swept = (jobId: string) =>
      jobWatch({
        jobId,
        end: 'ended',
        sweep: s,
        fired: [{ ...event({ state: 'in-sweep' }), notifiedAt: at(-MIN) }]
      })
    const first = await deliver([swept('1'), swept('2')], { catchUp: true })
    expect(prompts).toEqual([])
    expect(first.map((watch) => states(watch))).toEqual([['held'], ['held']])
    expect(
      notifications.some((entry) => entry.body?.includes('research watch wake s-sweep02'))
    ).toBe(true)
    const woken = releaseHeldResearchWatchEvents(first, { id: 's-sweep02' })
    expect(woken.released).toBe(2)
    await deliver(woken.watches)
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('sweep s-sweep02')
  })
})
