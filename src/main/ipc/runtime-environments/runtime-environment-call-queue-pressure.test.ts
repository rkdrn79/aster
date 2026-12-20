// A server's call queue that fills up says what filled it: one trace span when it gets deep, one
// when it first refuses a call, and one when it drains, each naming the busiest methods.

import { describe, expect, it, vi } from 'vitest'

const spans = vi.hoisted(() => new Array<{ name: string; attributes: Record<string, unknown> }>())

vi.mock('../../observability/tracer', () => ({
  startSpan: (name: string, options: { attributes: Record<string, unknown> }) => {
    spans.push({ name, attributes: options.attributes })
    return { end: () => {} }
  }
}))

import { enqueueRuntimeCall } from './runtime-environment-call-queue'

describe('runtime call queue pressure spans', () => {
  it('names the methods that filled a server queue, then says when it drained', async () => {
    const gates: (() => void)[] = []
    let open = false
    const hold = (): Promise<void> =>
      open ? Promise.resolve() : new Promise<void>((resolve) => gates.push(resolve))
    const calls = [
      ...Array.from({ length: 240 }, () =>
        enqueueRuntimeCall('environment-0123456789', 'files.stat', hold)
      ),
      ...Array.from({ length: 30 }, () =>
        enqueueRuntimeCall('environment-0123456789', 'files.readDir', hold)
      )
    ].map((call) => call.catch((error: unknown) => error))

    // A send still gets through, in its own lane.
    await expect(
      enqueueRuntimeCall('environment-0123456789', 'agentSession.send', async () => 'sent')
    ).resolves.toBe('sent')

    const pressure = spans.filter((span) => span.name === 'runtimeRpc.queuePressure')
    expect(pressure.map((span) => span.attributes.reason)).toEqual(['depth', 'overload'])
    expect(pressure[0]?.attributes).toMatchObject({
      selectorTag: 'environm',
      queued: 128,
      active: 8,
      topMethods: ['files.stat q128 a8']
    })
    expect(pressure[1]?.attributes).toMatchObject({
      rejectedMethod: 'files.readDir',
      scope: 'selector',
      topMethods: ['files.stat q232 a8', 'files.readDir q24 a0']
    })
    // Nothing that names the server beyond the start of its id.
    expect(JSON.stringify(pressure)).not.toContain('environment-0123456789')

    open = true
    for (const gate of gates.splice(0)) {
      gate()
    }
    await Promise.all(calls)
    const last = spans.at(-1)?.attributes
    // 256 bulk calls, and the send for the instant before its own slot took it.
    expect(last).toMatchObject({ reason: 'recovered', peakQueued: 257, rejectedTotal: 6 })
    expect(last?.rejectedByMethod).toEqual(['files.readDir 6'])
  })
})
