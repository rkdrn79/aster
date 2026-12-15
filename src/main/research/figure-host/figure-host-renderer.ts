// orcad's side of the render worker: one render at a time, each within a time limit (the thread is
// ended when it runs over, and a fresh one starts for the next render), the thread's heap capped,
// a scene-size cap before anything is sent, and the thread let go after a quiet minute so an idle
// host holds no renderer in memory.
import { Worker, type ResourceLimits } from 'node:worker_threads'
import { FigureHostError, describeFigureHostError } from './figure-host-errors'
import type { FigureHostRender } from './figure-host-render'
import type {
  FigureHostWorkerData,
  FigureHostWorkerReply,
  FigureHostWorkerRequest
} from './figure-host-worker-protocol'

/** A render past this is given up on: the host is far busier than a figure needs. */
export const HOST_RENDER_TIMEOUT_MS = 60_000
/** The worker is ended after this long with nothing to render. */
export const HOST_WORKER_IDLE_MS = 60_000
/** A scene file larger than this is not rendered on the host (the desktop still can). */
export const HOST_MAX_SCENE_CHARS = 32 * 1024 * 1024
const WORKER_LIMITS: ResourceLimits = { maxOldGenerationSizeMb: 512, maxYoungGenerationSizeMb: 64 }

/** The part of a worker thread the renderer uses; tests hand in a stand-in. */
export type FigureHostWorkerLike = {
  postMessage: (message: FigureHostWorkerRequest) => void
  on: (event: 'message' | 'error' | 'exit', listener: (value: unknown) => void) => unknown
  terminate: () => Promise<number>
}

export type FigureHostRenderer = {
  render: (sceneText: string) => Promise<FigureHostRender>
  close: () => Promise<void>
}

type Pending = {
  id: number
  resolve: (result: FigureHostRender) => void
  reject: (error: unknown) => void
}

function isReply(value: unknown): value is FigureHostWorkerReply {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof Reflect.get(Object(value), 'id') === 'number'
  )
}

function workerFailure(value: unknown): FigureHostError {
  const code = value && typeof value === 'object' ? Reflect.get(value, 'code') : undefined
  if (code === 'ERR_WORKER_OUT_OF_MEMORY') {
    return new FigureHostError(
      'too-large',
      `the scene needs more memory than this host's figure renderer may use (${WORKER_LIMITS.maxOldGenerationSizeMb} MB)`,
      false
    )
  }
  return new FigureHostError(
    'error',
    `the server's figure renderer stopped: ${describeFigureHostError(value).message}`,
    true
  )
}

export function createFigureHostRenderer(options: {
  workerPath: string
  workerData: FigureHostWorkerData
  timeoutMs?: number
  idleMs?: number
  makeWorker?: (path: string, data: FigureHostWorkerData) => FigureHostWorkerLike
}): FigureHostRenderer {
  const timeoutMs = options.timeoutMs ?? HOST_RENDER_TIMEOUT_MS
  const idleMs = options.idleMs ?? HOST_WORKER_IDLE_MS
  const makeWorker =
    options.makeWorker ??
    ((path, workerData) => new Worker(path, { workerData, resourceLimits: WORKER_LIMITS }))
  let worker: FigureHostWorkerLike | null = null
  let pending: Pending | null = null
  let nextId = 0
  let queue: Promise<unknown> = Promise.resolve()
  let idleTimer: ReturnType<typeof setTimeout> | null = null

  const settle = (fn: (entry: Pending) => void): void => {
    const entry = pending
    pending = null
    if (entry) {
      fn(entry)
    }
  }

  const stopWorker = (): Promise<unknown> => {
    const current = worker
    worker = null
    return current ? current.terminate().catch(() => undefined) : Promise.resolve()
  }

  const startWorker = (): FigureHostWorkerLike => {
    const started = makeWorker(options.workerPath, options.workerData)
    started.on('message', (value) => {
      if (!isReply(value) || pending?.id !== value.id) {
        return
      }
      settle((entry) =>
        value.ok
          ? entry.resolve(value.result)
          : entry.reject(
              new FigureHostError(value.error.kind, value.error.message, value.error.retryable)
            )
      )
    })
    started.on('error', (error) => {
      if (worker === started) {
        worker = null
      }
      settle((entry) => entry.reject(workerFailure(error)))
    })
    started.on('exit', () => {
      if (worker === started) {
        worker = null
      }
      settle((entry) => entry.reject(workerFailure(new Error('the thread exited'))))
    })
    return started
  }

  const renderNow = (sceneText: string): Promise<FigureHostRender> => {
    if (idleTimer) {
      clearTimeout(idleTimer)
      idleTimer = null
    }
    worker ??= startWorker()
    const current = worker
    nextId += 1
    const id = nextId
    return new Promise<FigureHostRender>((resolve, reject) => {
      const timer = setTimeout(() => {
        settle((entry) =>
          entry.reject(
            new FigureHostError(
              'timeout',
              `the render did not finish within ${Math.round(timeoutMs / 1000)} s on this host (it is busy, or the scene is very large)`,
              true
            )
          )
        )
        void stopWorker()
      }, timeoutMs)
      pending = {
        id,
        resolve: (result) => {
          clearTimeout(timer)
          resolve(result)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        }
      }
      current.postMessage({ id, sceneText })
    }).finally(() => {
      idleTimer = setTimeout(() => void stopWorker(), idleMs)
      idleTimer.unref?.()
    })
  }

  return {
    render: (sceneText) => {
      if (sceneText.length > HOST_MAX_SCENE_CHARS) {
        return Promise.reject(
          new FigureHostError(
            'too-large',
            `the scene file is ${Math.round(sceneText.length / 1024 / 1024)} MB, more than this host's figure renderer takes (${HOST_MAX_SCENE_CHARS / 1024 / 1024} MB); large embedded photos are the usual cause`,
            false
          )
        )
      }
      const run = queue.then(() => renderNow(sceneText))
      queue = run.catch(() => undefined)
      return run
    },
    close: async () => {
      if (idleTimer) {
        clearTimeout(idleTimer)
        idleTimer = null
      }
      settle((entry) =>
        entry.reject(new FigureHostError('error', 'the renderer was stopped', true))
      )
      await stopWorker()
    }
  }
}
