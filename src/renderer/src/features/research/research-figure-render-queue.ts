/** One figure waiting for its background render. */
export type FigureRenderJob<T> = {
  key: string
  value: T
  /** Higher first: 2 the harness asked, 1 the scene changed, 0 found stale on a first look. */
  priority: number
  dueAt: number
  queuedAt: number
  attempt: number
}

/** A job's answer: done, or try again later (an editor has it open and may render it itself). */
export type FigureRenderOutcome = 'done' | { retryInMs: number }

/** A render that ran past its time; the queue gives up on it so the next one can start. */
export class RenderTimeoutError extends Error {
  readonly afterMs: number

  constructor(afterMs: number) {
    super(`The render did not finish within ${Math.round(afterMs / 1000)} s.`)
    this.name = 'RenderTimeoutError'
    this.afterMs = afterMs
  }
}

export type FigureRenderQueueOptions<T> = {
  /** Renders one job. `signal` aborts when the job times out: stop writing then. */
  run: (job: FigureRenderJob<T>, signal: AbortSignal) => Promise<FigureRenderOutcome>
  /**
   * A job threw or timed out: what to do with it (retry later, or done). Without it a failed job is
   * dropped, to be tried again when its scene changes.
   */
  onFailure?: (
    job: FigureRenderJob<T>,
    error: unknown
  ) => FigureRenderOutcome | Promise<FigureRenderOutcome>
  /** A job that runs longer than this is given up on, so one stuck render cannot hold the queue. */
  timeoutMs?: number
  now?: () => number
  /** Renders at once; one keeps memory to one scene and one export at a time. */
  concurrency?: number
  /** Jobs kept waiting; past it the lowest-priority, latest-due one is dropped. */
  maxPending?: number
  /** Quiet time after a change before rendering, so a script's burst of writes renders once. */
  debounceMs?: number
  /** A job that keeps changing still renders this long after it was first queued. */
  maxWaitMs?: number
}

type Rerun<T> = { value: T; priority: number; delayMs: number }
type Running<T> = {
  job: FigureRenderJob<T>
  controller: AbortController
  startedAt: number
  /** Set once the queue has moved on, so a late answer from a timed-out render is ignored. */
  settled: boolean
}

/**
 * The background renderer's queue: debounced per figure, highest priority first, a bounded number
 * running and waiting. It has no timers of its own: `pump` runs what is due, and the caller calls
 * it on a tick that a hidden window does not throttle.
 */
export function createFigureRenderQueue<T>(options: FigureRenderQueueOptions<T>) {
  const now = options.now ?? Date.now
  const concurrency = options.concurrency ?? 1
  const maxPending = options.maxPending ?? 64
  const debounceMs = options.debounceMs ?? 1200
  const maxWaitMs = options.maxWaitMs ?? 6000
  const timeoutMs = options.timeoutMs ?? 5 * 60_000
  const pending = new Map<string, FigureRenderJob<T>>()
  const running = new Map<string, Running<T>>()
  const reruns = new Map<string, Rerun<T>>()

  function trim(): void {
    while (pending.size > maxPending) {
      const victim = [...pending.values()].sort(
        (a, b) => a.priority - b.priority || b.dueAt - a.dueAt
      )[0]
      pending.delete(victim.key)
    }
  }

  function schedule(
    key: string,
    value: T,
    { priority = 1, delayMs = debounceMs, attempt = 0 } = {}
  ): void {
    if (running.has(key)) {
      const rerun = reruns.get(key)
      reruns.set(key, {
        value,
        priority: Math.max(priority, rerun?.priority ?? priority),
        // Why the shortest: a harness request that came in mid-render must not wait out a debounce.
        delayMs: Math.min(delayMs, rerun?.delayMs ?? delayMs)
      })
      return
    }
    const at = now()
    const existing = pending.get(key)
    if (existing) {
      existing.value = value
      existing.priority = Math.max(existing.priority, priority)
      existing.dueAt = Math.min(at + delayMs, existing.queuedAt + maxWaitMs)
      existing.attempt = attempt
    } else {
      pending.set(key, { key, value, priority, dueAt: at + delayMs, queuedAt: at, attempt })
      trim()
    }
    pump()
  }

  function finish(job: FigureRenderJob<T>, outcome: FigureRenderOutcome | null): void {
    running.delete(job.key)
    const rerun = reruns.get(job.key)
    reruns.delete(job.key)
    if (rerun) {
      schedule(job.key, rerun.value, { priority: rerun.priority, delayMs: rerun.delayMs })
    } else if (outcome && outcome !== 'done') {
      schedule(job.key, job.value, {
        priority: job.priority,
        delayMs: outcome.retryInMs,
        attempt: job.attempt + 1
      })
    }
    pump()
  }

  function next(at: number): FigureRenderJob<T> | null {
    let best: FigureRenderJob<T> | null = null
    for (const job of pending.values()) {
      if (job.dueAt > at) {
        continue
      }
      if (
        !best ||
        job.priority > best.priority ||
        (job.priority === best.priority && job.dueAt < best.dueAt)
      ) {
        best = job
      }
    }
    return best
  }

  async function failed(
    job: FigureRenderJob<T>,
    error: unknown
  ): Promise<FigureRenderOutcome | null> {
    if (!options.onFailure) {
      return null
    }
    try {
      return await options.onFailure(job, error)
    } catch {
      return null
    }
  }

  /** Gives up on renders past their time. Why here: pump runs on the unthrottled tick. */
  function expire(at: number): void {
    for (const entry of running.values()) {
      if (entry.settled || at - entry.startedAt <= timeoutMs) {
        continue
      }
      entry.settled = true
      const error = new RenderTimeoutError(timeoutMs)
      entry.controller.abort(error)
      void failed(entry.job, error).then((outcome) => finish(entry.job, outcome))
      // Why now: the slot is free for the next render while the handler writes its note.
      running.delete(entry.job.key)
    }
  }

  function pump(): void {
    expire(now())
    while (running.size < concurrency) {
      const job = next(now())
      if (!job) {
        return
      }
      pending.delete(job.key)
      const entry: Running<T> = {
        job,
        controller: new AbortController(),
        startedAt: now(),
        settled: false
      }
      running.set(job.key, entry)
      void Promise.resolve()
        .then(() => options.run(job, entry.controller.signal))
        .then(
          (outcome) => {
            if (!entry.settled) {
              entry.settled = true
              finish(job, outcome)
            }
          },
          async (error: unknown) => {
            if (!entry.settled) {
              entry.settled = true
              // Why the failure handler: a failed render is told to the agent and retried, not lost.
              finish(job, await failed(job, error))
            }
          }
        )
    }
  }

  return {
    schedule,
    pump,
    cancel: (key: string) => {
      pending.delete(key)
      reruns.delete(key)
    },
    /**
     * Drops what waits and abandons what runs (its answer is ignored, its writes stop): this window
     * no longer leads, and the one that does starts over.
     */
    stop: () => {
      pending.clear()
      reruns.clear()
      for (const entry of running.values()) {
        entry.settled = true
        entry.controller.abort(new Error('The render was handed to another window.'))
      }
      running.clear()
    },
    size: () => pending.size + running.size,
    has: (key: string) => pending.has(key) || running.has(key)
  }
}

export type FigureRenderQueue<T> = ReturnType<typeof createFigureRenderQueue<T>>
