import { describe, expect, it, vi } from 'vitest'
import type {
  ServerAutoUpdateHostStatus,
  ServerAutoUpdateMode
} from '../../../shared/server-auto-update'
import { ServerAutoUpdateScheduler } from './server-auto-update-scheduler'
import {
  AGENTS_RECHECK_MS,
  WATCH_ONLY_HOLD_MAX_MS,
  type ScheduledServerUpdate,
  type ServerAutoUpdateSchedulerDeps,
  type ServerUpdateHold,
  type ServerVersionCheck
} from './server-auto-update-policy'
import type { ServerChatActivity } from './server-chat-activity'

const OLD = '0.1.0+db14881a735c'
const NEW = '0.1.3+5ac1e0ffee00'

type Timer = { run: () => void; ms: number; cancelled: boolean }

function harness(options: {
  mode?: ServerAutoUpdateMode
  versions?: ServerVersionCheck
  chats?: (ServerChatActivity | null)[]
  update?: ServerAutoUpdateSchedulerDeps['update']
}) {
  const timers: Timer[] = []
  const published: ServerAutoUpdateHostStatus[][] = []
  const traces: { event: string; attributes: Record<string, unknown> }[] = []
  const chatAnswers = [...(options.chats ?? [idle()])]
  let active = OLD
  const clock = { now: Date.parse('2026-11-29T10:00:00.000Z') }
  const deps: ServerAutoUpdateSchedulerDeps = {
    now: () => new Date(clock.now),
    setTimer: (run, ms) => {
      const timer = { run, ms, cancelled: false }
      timers.push(timer)
      return () => {
        timer.cancelled = true
      }
    },
    hosts: () => [
      {
        environmentId: 'env-vip',
        sshTargetId: 'ssh-vip',
        hostLabel: 'VIP',
        mode: options.mode ?? 'idle',
        modeSource: 'global'
      }
    ],
    versions: vi.fn(async () =>
      active === NEW
        ? { state: 'current' as const, activeVersion: NEW, bundledVersion: NEW }
        : (options.versions ?? { state: 'due' as const, activeVersion: OLD, bundledVersion: NEW })
    ),
    chats: vi.fn(async () => (chatAnswers.length > 1 ? chatAnswers.shift()! : chatAnswers[0]!)),
    update: vi.fn(
      options.update ??
        (async (_id, request) => {
          request.onUpdating()
          const hold = await request.hold(true)
          if (hold.refusedAgents !== undefined) {
            return {
              outcome: 'waiting' as const,
              wait: {
                reason: 'agents-working' as const,
                agents: hold.refusedAgents,
                ...(hold.refusedWaiting ? { waiting: hold.refusedWaiting } : {})
              },
              hold
            }
          }
          active = NEW
          return { outcome: 'updated' as const, activeVersion: NEW, previousVersion: OLD, hold }
        })
    ),
    resume: vi.fn<ServerAutoUpdateSchedulerDeps['resume']>(async (_id, chats) => ({
      continued: chats.mayCut.length,
      told: chats.background.filter((id) => !chats.mayCut.includes(id)).length
    })),
    publish: (statuses) => published.push(statuses),
    trace: (event, attributes) => traces.push({ event, attributes })
  }
  const scheduler = new ServerAutoUpdateScheduler(deps)
  const status = (): ServerAutoUpdateHostStatus => scheduler.statuses()[0]!
  const fireNext = async (): Promise<Timer> => {
    const timer = timers.find((candidate) => !candidate.cancelled)
    if (!timer) {
      throw new Error('no timer armed')
    }
    timer.cancelled = true
    timer.run()
    await vi.waitFor(() => expect(status().phase).not.toBe('checking'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    return timer
  }
  return { scheduler, deps, clock, timers, published, traces, status, fireNext }
}

function idle(patch: Partial<ServerChatActivity> = {}): ServerChatActivity {
  return { busy: [], waiting: [], background: [], recent: [], ...patch }
}

const busy = (...ids: string[]): ServerChatActivity =>
  idle({ busy: ids.map((sessionId) => ({ sessionId, agent: 'claude' })) })

/** A chat whose turn ended while it still waits on work it started. */
const waitingOn = (
  sessionId: string,
  work: { tasks?: number; subagents?: number; watches?: number }
): ServerChatActivity['waiting'][number] => ({
  sessionId,
  agent: 'claude',
  tasks: work.tasks ?? 0,
  subagents: work.subagents ?? 0,
  watches: work.watches ?? 0
})

describe('server auto-update scheduler', () => {
  it('updates an idle host on its own and records the outcome in the trace', async () => {
    const h = harness({})
    await h.scheduler.check('env-vip', 'startup')
    expect(h.deps.update).toHaveBeenCalledWith(
      'env-vip',
      expect.objectContaining({ intent: 'auto' })
    )
    expect(h.status()).toMatchObject({
      phase: 'updated',
      activeVersion: NEW,
      updatedFrom: OLD,
      updatedAt: '2026-11-29T10:00:00.000Z'
    })
    expect(h.published.some((list) => list[0]?.phase === 'updating')).toBe(true)
    expect(h.traces).toContainEqual({
      event: 'server.autoUpdate.outcome',
      attributes: expect.objectContaining({ host: 'VIP', outcome: 'updated', from: OLD, to: NEW })
    })
  })

  it('waits while agents work, re-checks, and updates once the host is idle', async () => {
    const h = harness({ chats: [busy('chat-a', 'chat-b'), idle()] })
    await h.scheduler.check('env-vip', 'connect')
    expect(h.deps.update).not.toHaveBeenCalled()
    expect(h.status()).toMatchObject({
      phase: 'waiting',
      wait: { reason: 'agents-working', agents: 2 }
    })
    expect(h.traces.at(-1)).toMatchObject({
      event: 'server.autoUpdate.waiting',
      attributes: { detail: '2 agents working on VIP' }
    })
    const timer = await h.fireNext()
    expect(timer.ms).toBe(AGENTS_RECHECK_MS)
    await vi.waitFor(() => expect(h.status().phase).toBe('updated'))
    expect(h.deps.update).toHaveBeenCalledTimes(1)
  })

  it('keeps the old server when chats start right before the stop', async () => {
    const h = harness({ chats: [idle(), busy('chat-late')] })
    await h.scheduler.check('env-vip', 'connect')
    expect(h.status()).toMatchObject({ phase: 'waiting', wait: { reason: 'agents-working' } })
    expect(h.status().activeVersion).toBe(OLD)
  })

  it('Update now runs past working agents and continues the chats it cut', async () => {
    const h = harness({ chats: [busy('chat-a', 'chat-b')] })
    const result = await h.scheduler.updateNow('env-vip')
    expect(result).toEqual({ outcome: 'updated', activeVersion: NEW, resumedChats: 2 })
    expect(h.deps.resume).toHaveBeenCalledWith('env-vip', {
      mayCut: ['chat-a', 'chat-b'],
      background: [],
      update: { id: expect.stringContaining(`${OLD}>${NEW}`), at: h.clock.now }
    })
    expect(h.status()).toMatchObject({ phase: 'updated', resumedChats: 2 })
    expect(h.traces.map((trace) => trace.event)).toContain('server.autoUpdate.chatsContinued')
  })

  it('also continues chats that moved just before the stop', async () => {
    const h = harness({ chats: [idle({ recent: ['chat-recent'] })] })
    await h.scheduler.check('env-vip', 'startup')
    expect(h.deps.resume).toHaveBeenCalledWith(
      'env-vip',
      expect.objectContaining({ mayCut: ['chat-recent'], background: [] })
    )
  })

  it('waits on a chat whose turn ended while its background shell or subagent runs', async () => {
    const waiting = idle({
      waiting: [waitingOn('chat-shell', { tasks: 1 })],
      background: ['chat-shell']
    })
    const h = harness({ chats: [waiting, idle()] })
    await h.scheduler.check('env-vip', 'connect')
    expect(h.deps.update).not.toHaveBeenCalled()
    expect(h.status()).toMatchObject({
      phase: 'waiting',
      wait: { reason: 'agents-working', agents: 0, waiting: 1 }
    })
    expect(h.traces.at(-1)).toMatchObject({
      attributes: { detail: '1 agent waiting on background work on VIP' }
    })
    await h.fireNext()
    await vi.waitFor(() => expect(h.status().phase).toBe('updated'))
    expect(h.deps.resume).not.toHaveBeenCalled()
  })

  it('counts working and waiting agents apart on the waiting line', async () => {
    const h = harness({
      chats: [
        idle({
          busy: busy('chat-a', 'chat-b').busy,
          waiting: [waitingOn('chat-sub', { subagents: 2 })],
          background: ['chat-sub']
        })
      ]
    })
    await h.scheduler.check('env-vip', 'connect')
    expect(h.status().wait).toMatchObject({ reason: 'agents-working', agents: 2, waiting: 1 })
    expect(h.traces.at(-1)).toMatchObject({
      attributes: { detail: '2 agents working, 1 waiting on background work on VIP' }
    })
  })

  it('keeps the old server when a chat starts waiting on background work right before the stop', async () => {
    const h = harness({
      chats: [
        idle(),
        idle({ waiting: [waitingOn('chat-late', { tasks: 1 })], background: ['chat-late'] })
      ]
    })
    await h.scheduler.check('env-vip', 'connect')
    expect(h.status()).toMatchObject({
      phase: 'waiting',
      wait: { reason: 'agents-working', agents: 0, waiting: 1 }
    })
    expect(h.status().activeVersion).toBe(OLD)
  })

  it('waits on chats watching research jobs only for a bounded time, then updates', async () => {
    const watching = idle({ waiting: [waitingOn('chat-watch', { watches: 1 })] })
    const h = harness({ chats: [watching] })
    await h.scheduler.check('env-vip', 'connect')
    expect(h.status()).toMatchObject({ phase: 'waiting', wait: { waiting: 1 } })
    h.clock.now += WATCH_ONLY_HOLD_MAX_MS - 1
    await h.fireNext()
    expect(h.status().phase).toBe('waiting')
    h.clock.now += 1
    await h.fireNext()
    await vi.waitFor(() => expect(h.status().phase).toBe('updated'))
    // The watch is saved on the host and checks again under the new server: nothing to tell.
    expect(h.deps.resume).not.toHaveBeenCalled()
  })

  it('restarts the watch-only hold once other background work joins it', async () => {
    const watching = idle({ waiting: [waitingOn('chat-watch', { watches: 1 })] })
    const shell = idle({
      waiting: [waitingOn('chat-watch', { watches: 1, tasks: 1 })],
      background: ['chat-watch']
    })
    const h = harness({ chats: [watching, shell, watching] })
    await h.scheduler.check('env-vip', 'connect')
    h.clock.now += WATCH_ONLY_HOLD_MAX_MS
    await h.fireNext()
    expect(h.status().phase).toBe('waiting')
    h.clock.now += 1
    await h.fireNext()
    expect(h.status().phase).toBe('waiting')
    expect(h.deps.update).not.toHaveBeenCalled()
  })

  it('Update now runs past background work and names the chats whose work it ended', async () => {
    const h = harness({
      chats: [
        idle({
          busy: busy('chat-a').busy,
          waiting: [waitingOn('chat-shell', { tasks: 1 }), waitingOn('chat-watch', { watches: 1 })],
          background: ['chat-a', 'chat-shell']
        })
      ]
    })
    const result = await h.scheduler.updateNow('env-vip')
    expect(h.deps.resume).toHaveBeenCalledWith('env-vip', {
      mayCut: ['chat-a'],
      background: ['chat-a', 'chat-shell'],
      update: { id: expect.stringContaining('env-vip'), at: h.clock.now }
    })
    expect(result).toEqual({ outcome: 'updated', activeVersion: NEW, resumedChats: 2 })
    expect(h.traces).toContainEqual({
      event: 'server.autoUpdate.chatsContinued',
      attributes: expect.objectContaining({
        continued: 1,
        backgroundCandidates: 2,
        toldBackgroundStopped: 1
      })
    })
  })

  it('reports a failed update with the old version still serving and does not retry', async () => {
    const h = harness({
      update: async (_id, request) => {
        request.onUpdating()
        await request.hold(true)
        return { outcome: 'failed', reason: 'The candidate did not become ready.' }
      }
    })
    await h.scheduler.check('env-vip', 'startup')
    expect(h.status()).toMatchObject({
      phase: 'failed',
      failure: 'The candidate did not become ready.',
      activeVersion: OLD
    })
    expect(h.timers.filter((timer) => !timer.cancelled)).toEqual([])
  })

  it('never touches a host whose setting is off', async () => {
    const h = harness({ mode: 'off' })
    await h.scheduler.check('env-vip', 'startup')
    expect(h.status().phase).toBe('off')
    expect(h.deps.versions).not.toHaveBeenCalled()
    expect(h.deps.chats).not.toHaveBeenCalled()
    expect(h.deps.update).not.toHaveBeenCalled()
  })

  it('asks first: reports the update and waits for Update now', async () => {
    const h = harness({ mode: 'ask' })
    await h.scheduler.check('env-vip', 'startup')
    expect(h.status()).toMatchObject({ phase: 'waiting', wait: { reason: 'ask' } })
    expect(h.deps.update).not.toHaveBeenCalled()
    await h.scheduler.updateNow('env-vip')
    expect(h.status().phase).toBe('updated')
  })

  it('shows an up-to-date host without probing its chats', async () => {
    const h = harness({
      versions: { state: 'current', activeVersion: NEW, bundledVersion: NEW }
    })
    await h.scheduler.check('env-vip', 'startup')
    expect(h.status()).toMatchObject({ phase: 'up-to-date', activeVersion: NEW })
    expect(h.deps.chats).not.toHaveBeenCalled()
  })

  it('waits on a host it cannot reach and does not call that idle', async () => {
    const h = harness({ chats: [null] })
    await h.scheduler.check('env-vip', 'startup')
    expect(h.status()).toMatchObject({ phase: 'waiting', wait: { reason: 'unreachable' } })
    expect(h.deps.update).not.toHaveBeenCalled()
  })

  it('reports the Slack bridge the update paused', async () => {
    const hold: ServerUpdateHold = {
      mayCut: [],
      slackBridge: { kind: 'old', unit: 'aster-slack-bridge-e81daafe.service' }
    }
    const h = harness({
      update: async (): Promise<ScheduledServerUpdate & { hold?: ServerUpdateHold }> => ({
        outcome: 'updated',
        activeVersion: NEW,
        previousVersion: OLD,
        hold
      })
    })
    await h.scheduler.check('env-vip', 'startup')
    expect(h.status().slackBridge).toEqual(hold.slackBridge)
  })

  it('leaves a host it is not connected to alone until it connects', async () => {
    const h = harness({ versions: { state: 'offline' } })
    await h.scheduler.check('env-vip', 'startup')
    expect(h.status().phase).toBe('unknown')
    expect(h.deps.chats).not.toHaveBeenCalled()
    expect(h.timers.filter((timer) => !timer.cancelled)).toEqual([])
    expect(h.traces).toEqual([])
  })

  it('folds overlapping checks of one host into one', async () => {
    const h = harness({})
    await Promise.all([h.scheduler.check('env-vip', 'a'), h.scheduler.check('env-vip', 'b')])
    expect(h.deps.update).toHaveBeenCalledTimes(1)
  })
})
