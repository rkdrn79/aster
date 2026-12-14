import { describe, expect, it } from 'vitest'
import {
  RenderTimeoutError,
  createFigureRenderQueue,
  type FigureRenderOutcome
} from './research-figure-render-queue'

function harness(outcome: (key: string) => FigureRenderOutcome = () => 'done') {
  let clock = 0
  const started: string[] = []
  const finishers: (() => void)[] = []
  const queue = createFigureRenderQueue<string>({
    now: () => clock,
    debounceMs: 1000,
    maxWaitMs: 4000,
    maxPending: 3,
    run: (job) => {
      started.push(`${job.key}#${job.attempt}`)
      return new Promise((resolve) => finishers.push(() => resolve(outcome(job.key))))
    }
  })
  const finishAll = async (): Promise<void> => {
    while (finishers.length) {
      finishers.shift()?.()
      await Promise.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
  return {
    queue,
    started,
    finishAll,
    at: (ms: number) => {
      clock = ms
      queue.pump()
    }
  }
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('the background render queue', () => {
  it('renders a burst of writes to one figure once, after the writes stop', async () => {
    const { queue, started, at } = harness()
    queue.schedule('fig', 'v1')
    at(500)
    queue.schedule('fig', 'v2')
    at(1400)
    await tick()
    expect(started).toEqual([])
    at(1500)
    await tick()
    expect(started).toEqual(['fig#0'])
  })

  it('still renders a figure that keeps changing, once its longest wait is up', async () => {
    const { queue, started, at } = harness()
    for (let ms = 0; ms <= 4000; ms += 500) {
      at(ms)
      queue.schedule('fig', `v${ms}`)
    }
    await tick()
    expect(started).toEqual(['fig#0'])
  })

  it('runs one at a time, the harness request first, and drops the least wanted when full', async () => {
    const { queue, started, at, finishAll } = harness()
    queue.schedule('stale', 's', { priority: 0, delayMs: 0 })
    await tick()
    queue.schedule('old', 'o', { priority: 0, delayMs: 0 })
    queue.schedule('changed', 'c', { priority: 1, delayMs: 0 })
    queue.schedule('asked', 'a', { priority: 2, delayMs: 0 })
    queue.schedule('another', 'x', { priority: 1, delayMs: 0 })
    at(1)
    await tick()
    expect(started).toEqual(['stale#0'])
    expect(queue.has('old')).toBe(false)
    await finishAll()
    expect(started).toEqual(['stale#0', 'asked#0', 'changed#0', 'another#0'])
  })

  it('renders again when the scene changed during its render, and retries a deferred one', async () => {
    const { queue, started, at, finishAll } = harness((key) =>
      key === 'open' ? { retryInMs: 8000 } : 'done'
    )
    queue.schedule('fig', 'v1', { delayMs: 0 })
    await tick()
    queue.schedule('fig', 'v2', { delayMs: 0 })
    await finishAll()
    at(1000)
    await finishAll()
    expect(started).toEqual(['fig#0', 'fig#0'])
    queue.schedule('open', 'o', { delayMs: 0 })
    await tick()
    await finishAll()
    at(8999)
    await tick()
    expect(started.at(-1)).toBe('open#0')
    at(9000)
    await tick()
    expect(started.at(-1)).toBe('open#1')
  })

  it('gives up on a render that never ends, so one stuck figure cannot hold the others', async () => {
    let clock = 0
    const started: string[] = []
    const signals = new Map<string, AbortSignal>()
    const failures: [string, unknown][] = []
    const queue = createFigureRenderQueue<string>({
      now: () => clock,
      timeoutMs: 60_000,
      // Why never settling: a window that is covered runs no animation frames, and the PDF
      // preview waited on one.
      run: (job, signal) => {
        started.push(job.key)
        signals.set(job.key, signal)
        return new Promise(() => undefined)
      },
      onFailure: (job, error) => {
        failures.push([job.key, error])
        return 'done'
      }
    })
    queue.schedule('stuck', 's', { delayMs: 0 })
    queue.schedule('next', 'n', { delayMs: 0 })
    clock = 1
    queue.pump()
    await tick()
    expect(started).toEqual(['stuck'])
    clock = 60_000
    queue.pump()
    await tick()
    expect(started).toEqual(['stuck'])
    clock = 60_002
    queue.pump()
    await tick()
    expect(failures).toHaveLength(1)
    expect(failures[0][0]).toBe('stuck')
    expect(failures[0][1]).toBeInstanceOf(RenderTimeoutError)
    expect(signals.get('stuck')?.aborted).toBe(true)
    expect(started).toEqual(['stuck', 'next'])
    expect(queue.has('stuck')).toBe(false)
  })

  it('ignores the late answer of a render it gave up on', async () => {
    let clock = 0
    const answers: ((outcome: FigureRenderOutcome) => void)[] = []
    const failed: string[] = []
    const started: string[] = []
    const queue = createFigureRenderQueue<string>({
      now: () => clock,
      timeoutMs: 1000,
      run: (job) => {
        started.push(`${job.key}#${job.attempt}`)
        return new Promise((resolve) => answers.push(resolve))
      },
      onFailure: (job) => {
        failed.push(job.key)
        return { retryInMs: 500 }
      }
    })
    queue.schedule('fig', 'v', { delayMs: 0 })
    clock = 1500
    queue.pump()
    await tick()
    expect(failed).toEqual(['fig'])
    // The first render wakes up and says "done" after the queue moved on: no effect on the retry.
    answers[0]('done')
    await tick()
    clock = 2100
    queue.pump()
    await tick()
    expect(started).toEqual(['fig#0', 'fig#1'])
  })

  it('hands a thrown render to the failure handler, which may retry it later', async () => {
    let clock = 0
    const started: string[] = []
    const queue = createFigureRenderQueue<string>({
      now: () => clock,
      run: async (job) => {
        started.push(`${job.key}#${job.attempt}`)
        throw new Error('host dropped')
      },
      onFailure: (job) => (job.attempt < 2 ? { retryInMs: 15_000 } : 'done')
    })
    queue.schedule('fig', 'v', { delayMs: 0 })
    await tick()
    clock = 15_000
    queue.pump()
    await tick()
    clock = 30_000
    queue.pump()
    await tick()
    clock = 90_000
    queue.pump()
    await tick()
    expect(started).toEqual(['fig#0', 'fig#1', 'fig#2'])
    expect(queue.size()).toBe(0)
  })

  it('drops a thrown render when nothing handles it, as before', async () => {
    const queue = createFigureRenderQueue<string>({
      run: async () => {
        throw new Error('nope')
      }
    })
    queue.schedule('fig', 'v', { delayMs: 0 })
    await tick()
    expect(queue.size()).toBe(0)
  })

  it('renders two at a time when allowed, the harness request first', async () => {
    let clock = 0
    const started: string[] = []
    const queue = createFigureRenderQueue<string>({
      now: () => clock,
      concurrency: 2,
      run: (job) => {
        started.push(job.key)
        return new Promise(() => undefined)
      }
    })
    queue.schedule('big', 'b', { priority: 0, delayMs: 0 })
    queue.schedule('later', 'l', { priority: 0, delayMs: 5000 })
    queue.schedule('asked', 'a', { priority: 2, delayMs: 0 })
    await tick()
    // The request does not wait for the big scene that holds one slot: it takes the other.
    expect(started).toEqual(['big', 'asked'])
    clock = 6000
    queue.pump()
    await tick()
    expect(started).toEqual(['big', 'asked'])
  })

  it('renders a request that came in mid-render at once, not after a debounce', async () => {
    let clock = 0
    const started: string[] = []
    const finishers: (() => void)[] = []
    const queue = createFigureRenderQueue<string>({
      now: () => clock,
      debounceMs: 1200,
      run: (job) => {
        started.push(`${job.key}:${job.value}`)
        return new Promise((resolve) => finishers.push(() => resolve('done')))
      }
    })
    queue.schedule('fig', 'v1', { delayMs: 0 })
    await tick()
    // The agent asked for a preview of the version it just wrote while v1 was still drawing.
    queue.schedule('fig', 'v2', { priority: 2, delayMs: 0 })
    finishers.shift()?.()
    await tick()
    expect(started).toEqual(['fig:v1', 'fig:v2'])
  })

  it('stops: drops what waits, abandons what runs, and ignores its late answer', async () => {
    let clock = 0
    const started: string[] = []
    const signals: AbortSignal[] = []
    const failures: string[] = []
    const answers: ((outcome: FigureRenderOutcome) => void)[] = []
    const queue = createFigureRenderQueue<string>({
      now: () => clock,
      run: (job, signal) => {
        started.push(job.key)
        signals.push(signal)
        return new Promise((resolve) => answers.push(resolve))
      },
      onFailure: (job) => {
        failures.push(job.key)
        return 'done'
      }
    })
    queue.schedule('running', 'r', { delayMs: 0 })
    queue.schedule('waiting', 'w', { delayMs: 0 })
    await tick()
    queue.stop()
    expect(signals[0].aborted).toBe(true)
    expect(queue.size()).toBe(0)
    // The abandoned render answers late with a retry: nothing is scheduled from it.
    answers[0]({ retryInMs: 1000 })
    clock = 5000
    queue.pump()
    await tick()
    expect(started).toEqual(['running'])
    expect(failures).toEqual([])
    expect(queue.size()).toBe(0)
  })
})
