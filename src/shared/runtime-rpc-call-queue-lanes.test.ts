import { describe, expect, it, vi } from 'vitest'
import {
  RUNTIME_RPC_MAX_QUEUED_CALLS_PER_SELECTOR,
  RuntimeRpcCallQueuePool
} from './runtime-rpc-call-queue'
import { isInteractiveRuntimeMethod, runtimeRpcCallLane } from './runtime-rpc-call-lanes'
import type { RuntimeRpcQueuePressureEvent } from './runtime-rpc-call-queue-accounting'
import { runtimeRpcCallJoinKey } from './runtime-rpc-call-join'

/** Bulk calls that hold their slot until released, like reads a slow link has not answered. */
function holdBulk(
  pool: RuntimeRpcCallQueuePool,
  method: string,
  count: number
): { settled: Promise<unknown>[]; release: () => void } {
  const gates: (() => void)[] = []
  let open = false
  const settled = Array.from({ length: count }, () =>
    pool
      .enqueue('server-a', method, () =>
        open ? Promise.resolve() : new Promise<void>((resolve) => gates.push(resolve))
      )
      .catch((error: unknown) => error)
  )
  return {
    settled,
    release: () => {
      open = true
      for (const gate of gates.splice(0)) {
        gate()
      }
    }
  }
}

describe('runtime RPC interactive lane', () => {
  it('names a person’s writes interactive and leaves bulk reads in their lanes', () => {
    for (const method of [
      'agentSession.send',
      'agentSession.cancel',
      'agentSession.respondToQuestion',
      'session.tabs.close',
      'researchProposals.decide'
    ]) {
      expect(isInteractiveRuntimeMethod(method)).toBe(true)
    }
    expect(runtimeRpcCallLane('files.readChunk')).toBe('foreground')
    expect(runtimeRpcCallLane('git.status')).toBe('background')
    expect(runtimeRpcCallLane('agentSession.history')).toBe('foreground')
    expect(runtimeRpcCallLane('agentSession.history', 'interactive')).toBe('interactive')
  })

  it('sends at once while a full bulk queue holds every slot', async () => {
    const pool = new RuntimeRpcCallQueuePool()
    const bulk = holdBulk(pool, 'files.readChunk', 8 + RUNTIME_RPC_MAX_QUEUED_CALLS_PER_SELECTOR)
    await vi.waitFor(() => expect(pool.snapshot('server-a').active).toBe(8))
    // The bulk lane is full: one more read is turned away.
    await expect(
      pool.enqueue('server-a', 'files.readChunk', async () => 'late')
    ).rejects.toMatchObject({ code: 'runtime_rpc_queue_overloaded', scope: 'selector' })

    const startedAt = Date.now()
    await expect(pool.enqueue('server-a', 'agentSession.send', async () => 'sent')).resolves.toBe(
      'sent'
    )
    await expect(
      pool.enqueue('server-a', 'agentSession.history', async () => 'checked', 0, undefined, {
        lane: 'interactive'
      })
    ).resolves.toBe('checked')
    expect(Date.now() - startedAt).toBeLessThan(100)

    bulk.release()
    await Promise.all(bulk.settled)
    expect(pool.snapshot('server-a').queued).toBe(0)
  })

  it('serves queued interactive calls before queued bulk calls, in their own slots', async () => {
    const pool = new RuntimeRpcCallQueuePool(1, 1, 256, 2048, 1_000_000, {
      interactiveConcurrency: 1
    })
    const order: string[] = []
    const gates: (() => void)[] = []
    const hold = (label: string) => () => {
      order.push(label)
      return new Promise<void>((resolve) => gates.push(resolve))
    }
    const calls = [
      pool.enqueue('server-a', 'files.readChunk', hold('read-1')),
      pool.enqueue('server-a', 'files.readChunk', hold('read-2')),
      pool.enqueue('server-a', 'agentSession.send', hold('send-1')),
      pool.enqueue('server-a', 'agentSession.cancel', hold('stop-1'))
    ]
    // The send runs beside the read in its own slot; the stop waits only for the send.
    await vi.waitFor(() => expect(order).toEqual(['read-1', 'send-1']))
    gates.splice(1, 1)[0]?.()
    await vi.waitFor(() => expect(order).toEqual(['read-1', 'send-1', 'stop-1']))
    while (order.length < 4 || gates.length > 0) {
      gates.shift()?.()
      await Promise.resolve()
    }
    await Promise.all(calls)
    expect(order).toEqual(['read-1', 'send-1', 'stop-1', 'read-2'])
  })

  it('caps the interactive lane on its own', async () => {
    const pool = new RuntimeRpcCallQueuePool(8, 2, 256, 2048, 1_000_000, {
      interactiveConcurrency: 1,
      maxInteractiveQueuedPerSelector: 2
    })
    let release = (): void => {}
    const first = pool.enqueue(
      'server-a',
      'agentSession.send',
      () => new Promise<void>((resolve) => (release = resolve))
    )
    const queued = [1, 2].map(() => pool.enqueue('server-a', 'agentSession.send', async () => 'ok'))
    await expect(
      pool.enqueue('server-a', 'agentSession.send', async () => 'x')
    ).rejects.toMatchObject({ scope: 'interactive' })
    // Bulk work is not counted against the interactive cap, nor the other way round.
    await expect(pool.enqueue('server-a', 'files.readChunk', async () => 'read')).resolves.toBe(
      'read'
    )
    release()
    await expect(Promise.all([first, ...queued])).resolves.toEqual([undefined, 'ok', 'ok'])
  })
})

describe('runtime RPC queue accounting', () => {
  it('reports what fills the queue once, then once when it drains', async () => {
    const events: RuntimeRpcQueuePressureEvent[] = []
    const pool = new RuntimeRpcCallQueuePool(2, 1, 6, 2048, 1_000_000, {
      onPressure: (event) => events.push(event),
      warningDepth: 4,
      recoveredDepth: 1
    })
    const gates: (() => void)[] = []
    const hold = () => new Promise<void>((resolve) => gates.push(resolve))
    const calls = [
      ...Array.from({ length: 6 }, () => pool.enqueue('server-a', 'files.readChunk', hold)),
      pool.enqueue('server-a', 'researchProject.runRead', hold),
      pool.enqueue('server-a', 'git.status', hold)
    ]
    const rejected = Array.from({ length: 5 }, () =>
      pool.enqueue('server-a', 'files.readChunk', hold).catch((error: unknown) => error)
    )
    await Promise.all(rejected)

    expect(events.map((event) => event.reason)).toEqual(['depth', 'overload'])
    expect(events[0]).toMatchObject({
      selector: 'server-a',
      queued: 4,
      active: 2,
      topMethods: [{ method: 'files.readChunk', queued: 4, active: 2 }]
    })
    expect(events[1]).toMatchObject({
      reason: 'overload',
      rejectedMethod: 'files.readChunk',
      scope: 'selector',
      queued: 6
    })
    expect(events[1]?.topMethods.map((entry) => entry.method)).toEqual([
      'files.readChunk',
      'git.status',
      'researchProject.runRead'
    ])

    while (events.length < 3) {
      gates.shift()?.()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    expect(events[2]).toMatchObject({
      reason: 'recovered',
      peakQueued: 6,
      rejectedTotal: 5,
      rejectedByMethod: [{ method: 'files.readChunk', count: 5 }]
    })
    while (gates.length > 0 || pool.snapshot('server-a').active > 0) {
      gates.shift()?.()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    await Promise.all(calls)
    expect(pool.snapshot('server-a')).toEqual({
      selector: 'server-a',
      queued: 0,
      active: 0,
      interactiveQueued: 0,
      topMethods: []
    })
  })

  it('counts cancelled calls out of the queue', async () => {
    const pool = new RuntimeRpcCallQueuePool(1, 1)
    let release = (): void => {}
    const first = pool.enqueue(
      'server-a',
      'files.read',
      () => new Promise<void>((r) => (release = r))
    )
    const controller = new AbortController()
    const cancelled = pool.enqueue(
      'server-a',
      'files.readChunk',
      async () => 'x',
      0,
      controller.signal
    )
    expect(pool.snapshot('server-a').topMethods).toContainEqual({
      method: 'files.readChunk',
      queued: 1,
      active: 0
    })
    controller.abort()
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    expect(pool.snapshot('server-a').topMethods).toEqual([
      { method: 'files.read', queued: 0, active: 1 }
    ])
    release()
    await first
  })

  it('keeps a throwing pressure listener from failing the call', async () => {
    const pool = new RuntimeRpcCallQueuePool(1, 1, 1, 2048, 1_000_000, {
      onPressure: () => {
        throw new Error('sink failed')
      },
      warningDepth: 1
    })
    let release = (): void => {}
    const first = pool.enqueue(
      'server-a',
      'files.read',
      () => new Promise<void>((r) => (release = r))
    )
    const second = pool.enqueue('server-a', 'files.read', async () => 'second')
    await expect(pool.enqueue('server-a', 'files.read', async () => 'x')).rejects.toMatchObject({
      scope: 'selector'
    })
    release()
    await expect(Promise.all([first, second])).resolves.toEqual([undefined, 'second'])
  })
})

describe('runtime RPC waiting-read joins', () => {
  it('answers an identical read asked while the first still waits, without queueing a copy', async () => {
    const pool = new RuntimeRpcCallQueuePool(1, 1)
    let release = (): void => {}
    const blocker = pool.enqueue(
      'server-a',
      'files.read',
      () => new Promise<void>((r) => (release = r))
    )
    const runs: string[] = []
    const stat = (label: string) => async () => {
      runs.push(label)
      return { size: runs.length }
    }
    const key = runtimeRpcCallJoinKey('files.stat', { path: '/p/a.json' }, 15_000)
    const first = pool.enqueue('server-a', 'files.stat', stat('first'), 0, undefined, {
      joinKey: key
    })
    const second = pool.enqueue('server-a', 'files.stat', stat('second'), 0, undefined, {
      joinKey: key
    })
    const other = pool.enqueue('server-a', 'files.stat', stat('other'), 0, undefined, {
      joinKey: runtimeRpcCallJoinKey('files.stat', { path: '/p/b.json' }, 15_000)
    })
    expect(second).toBe(first)
    expect(pool.snapshot('server-a').queued).toBe(2)
    release()
    await expect(Promise.all([blocker, first, second, other])).resolves.toEqual([
      undefined,
      { size: 1 },
      { size: 1 },
      { size: 2 }
    ])
    expect(runs).toEqual(['first', 'other'])
  })

  it('never joins a read that already went out, a write, or a caller that can cancel', async () => {
    expect(runtimeRpcCallJoinKey('files.write', { path: '/p/a' })).toBeNull()
    expect(runtimeRpcCallJoinKey('agentSession.send', {})).toBeNull()
    const pool = new RuntimeRpcCallQueuePool(1, 1)
    const key = runtimeRpcCallJoinKey('files.stat', { path: '/p/a.json' })
    let release = (): void => {}
    const running = pool.enqueue(
      'server-a',
      'files.stat',
      () => new Promise<string>((r) => (release = () => r('old'))),
      0,
      undefined,
      { joinKey: key }
    )
    const after = pool.enqueue('server-a', 'files.stat', async () => 'new', 0, undefined, {
      joinKey: key
    })
    const cancellable = pool.enqueue(
      'server-a',
      'files.stat',
      async () => 'own',
      0,
      new AbortController().signal,
      { joinKey: key }
    )
    expect(after).not.toBe(running)
    expect(cancellable).not.toBe(after)
    release()
    await expect(Promise.all([running, after, cancellable])).resolves.toEqual(['old', 'new', 'own'])
  })
})
