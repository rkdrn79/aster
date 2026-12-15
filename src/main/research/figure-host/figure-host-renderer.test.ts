import { describe, expect, it } from 'vitest'
import type { FigureHostRender } from './figure-host-render'
import {
  HOST_MAX_SCENE_CHARS,
  createFigureHostRenderer,
  type FigureHostWorkerLike
} from './figure-host-renderer'
import type { FigureHostWorkerRequest } from './figure-host-worker-protocol'

const RESULT: FigureHostRender = {
  png: new Uint8Array([1]),
  widthPx: 10,
  heightPx: 5,
  print: new Uint8Array([2]),
  printDpi: 150,
  lint: null,
  pdf: new Uint8Array([3])
}

type FakeWorker = FigureHostWorkerLike & {
  requests: FigureHostRequest[]
  emit: (event: 'message' | 'error' | 'exit', value: unknown) => void
  terminated: boolean
}
type FigureHostRequest = FigureHostWorkerRequest

function fakeWorkers(answer: (worker: FakeWorker, request: FigureHostRequest) => void) {
  const made: FakeWorker[] = []
  const makeWorker = (): FigureHostWorkerLike => {
    const listeners = new Map<string, ((value: unknown) => void)[]>()
    const worker: FakeWorker = {
      requests: [],
      terminated: false,
      postMessage: (request) => {
        worker.requests.push(request)
        queueMicrotask(() => answer(worker, request))
      },
      on: (event, listener) => {
        listeners.set(event, [...(listeners.get(event) ?? []), listener])
        return worker
      },
      emit: (event, value) => listeners.get(event)?.forEach((listener) => listener(value)),
      terminate: async () => {
        worker.terminated = true
        return 0
      }
    }
    made.push(worker)
    return worker
  }
  return { made, makeWorker }
}

const options = {
  workerPath: '/x/figure-host-worker.js',
  workerData: { wasmPath: 'w', fontsDir: 'f' }
}

describe("orcad's render worker", () => {
  it('renders one scene at a time on one worker, and lets it go when idle', async () => {
    const { made, makeWorker } = fakeWorkers((worker, request) =>
      worker.emit('message', { id: request.id, ok: true, result: RESULT })
    )
    const renderer = createFigureHostRenderer({ ...options, makeWorker, idleMs: 20 })
    const [first, second] = await Promise.all([
      renderer.render('{"a":1}'),
      renderer.render('{"b":2}')
    ])
    expect(first).toEqual(RESULT)
    expect(second).toEqual(RESULT)
    expect(made).toHaveLength(1)
    expect(made[0].requests.map((request) => request.sceneText)).toEqual(['{"a":1}', '{"b":2}'])
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(made[0].terminated).toBe(true)
    await renderer.close()
  })

  it("passes the worker's own reason on, kind and retry advice included", async () => {
    const { makeWorker } = fakeWorkers((worker, request) =>
      worker.emit('message', {
        id: request.id,
        ok: false,
        error: { kind: 'blank', message: 'Aster drew nothing usable: blank', retryable: false }
      })
    )
    const renderer = createFigureHostRenderer({ ...options, makeWorker })
    await expect(renderer.render('{}')).rejects.toMatchObject({
      kind: 'blank',
      retryable: false,
      message: 'Aster drew nothing usable: blank'
    })
    await renderer.close()
  })

  it('ends a render that runs too long and starts a fresh worker for the next', async () => {
    let calls = 0
    const { made, makeWorker } = fakeWorkers((worker, request) => {
      calls += 1
      if (calls > 1) {
        worker.emit('message', { id: request.id, ok: true, result: RESULT })
      }
    })
    const renderer = createFigureHostRenderer({ ...options, makeWorker, timeoutMs: 30 })
    await expect(renderer.render('{}')).rejects.toMatchObject({ kind: 'timeout', retryable: true })
    expect(made[0].terminated).toBe(true)
    await expect(renderer.render('{}')).resolves.toEqual(RESULT)
    expect(made).toHaveLength(2)
    await renderer.close()
  })

  it('says a scene that runs the worker out of memory is too large, not worth a retry', async () => {
    const { makeWorker } = fakeWorkers((worker) =>
      worker.emit('error', Object.assign(new Error('heap'), { code: 'ERR_WORKER_OUT_OF_MEMORY' }))
    )
    const renderer = createFigureHostRenderer({ ...options, makeWorker })
    await expect(renderer.render('{}')).rejects.toMatchObject({
      kind: 'too-large',
      retryable: false
    })
    await renderer.close()
  })

  it('refuses a scene file over the size cap before any worker starts', async () => {
    const { made, makeWorker } = fakeWorkers(() => undefined)
    const renderer = createFigureHostRenderer({ ...options, makeWorker })
    await expect(renderer.render('x'.repeat(HOST_MAX_SCENE_CHARS + 1))).rejects.toMatchObject({
      kind: 'too-large',
      retryable: false
    })
    expect(made).toHaveLength(0)
  })
})
