import { abortSignalReason } from './abort-signal-reason'
import { RuntimeRpcCallFifo } from './runtime-rpc-call-fifo'
import { REMOTE_RUNTIME_MAX_PREPARED_RPC_BYTES } from './remote-runtime-memory-limits'
import {
  isLongWaitRuntimeMethod,
  runtimeRpcCallLane,
  type RuntimeRpcCallLane,
  type RuntimeRpcCallLaneHint
} from './runtime-rpc-call-lanes'
import {
  RuntimeRpcCallQueueAccounting,
  type RuntimeRpcQueueOverloadScope,
  type RuntimeRpcQueuePressureListener
} from './runtime-rpc-call-queue-accounting'

export { isBackgroundRuntimeMethod } from './runtime-rpc-call-lanes'

const DEFAULT_REMOTE_RUNTIME_CALL_CONCURRENCY = 8
const DEFAULT_REMOTE_RUNTIME_BACKGROUND_CALL_CONCURRENCY = 2
/** Interactive calls run in slots of their own, on top of the bulk lanes' slots. */
const DEFAULT_REMOTE_RUNTIME_INTERACTIVE_CALL_CONCURRENCY = 4
export const RUNTIME_RPC_MAX_QUEUED_CALLS_PER_SELECTOR = 256
export const RUNTIME_RPC_MAX_QUEUED_CALLS_TOTAL = 2_048
/** A person makes these one at a time; a server holding this many unsent is not answering. */
export const RUNTIME_RPC_MAX_QUEUED_INTERACTIVE_CALLS_PER_SELECTOR = 64
export const RUNTIME_RPC_QUEUE_OVERLOAD_CODE = 'runtime_rpc_queue_overloaded'

export class RuntimeRpcCallQueueOverloadError extends Error {
  readonly code = RUNTIME_RPC_QUEUE_OVERLOAD_CODE

  constructor(readonly scope: RuntimeRpcQueueOverloadScope) {
    super('Remote runtime call queue is full; retry after current calls finish.')
    this.name = 'RuntimeRpcCallQueueOverloadError'
  }
}

export type RuntimeRpcCallQueueOptions = {
  interactiveConcurrency?: number
  maxInteractiveQueuedPerSelector?: number
  /** Bytes interactive calls may retain, apart from the bulk lanes' budget. */
  maxInteractiveRetainedBytes?: number
  onPressure?: RuntimeRpcQueuePressureListener
  warningDepth?: number
  recoveredDepth?: number
}

type AnyQueuedCall = {
  selector: string
  method: string
  /** Identical reads asked while this one waits share its answer. */
  joinKey?: string
  lane: RuntimeRpcCallLane
  retainedBytes: number
  /** Runs the caller's work and settles its promise with the outcome; never rejects itself. */
  runAndSettle: () => Promise<void>
  reject: (error: unknown) => void
  started: boolean
  signal?: AbortSignal
  onAbort?: () => void
}

type RuntimeCallQueue = {
  /** Running bulk (foreground and background) calls; interactive ones count apart. */
  active: number
  backgroundActive: number
  interactiveActive: number
  lanes: Record<RuntimeRpcCallLane, RuntimeRpcCallFifo<AnyQueuedCall>>
  /** Joinable reads not yet started, by join key, with the promise their callers share. */
  waiting: Map<string, { call: AnyQueuedCall; settled: Promise<unknown> }>
}

export class RuntimeRpcCallQueuePool {
  private readonly queues = new Map<string, RuntimeCallQueue>()
  private readonly accounting: RuntimeRpcCallQueueAccounting
  private readonly interactiveConcurrency: number
  private readonly maxInteractiveQueuedPerSelector: number
  private readonly maxInteractiveRetainedBytes: number
  /** Queued bulk calls across every server; interactive ones are capped per server instead. */
  private queuedCallCount = 0
  private retainedCallBytes = 0
  private retainedInteractiveBytes = 0

  constructor(
    private readonly concurrency = DEFAULT_REMOTE_RUNTIME_CALL_CONCURRENCY,
    private readonly backgroundConcurrency = DEFAULT_REMOTE_RUNTIME_BACKGROUND_CALL_CONCURRENCY,
    private readonly maxQueuedPerSelector = RUNTIME_RPC_MAX_QUEUED_CALLS_PER_SELECTOR,
    private readonly maxQueuedTotal = RUNTIME_RPC_MAX_QUEUED_CALLS_TOTAL,
    private readonly maxRetainedBytes = REMOTE_RUNTIME_MAX_PREPARED_RPC_BYTES,
    options: RuntimeRpcCallQueueOptions = {}
  ) {
    this.interactiveConcurrency =
      options.interactiveConcurrency ?? DEFAULT_REMOTE_RUNTIME_INTERACTIVE_CALL_CONCURRENCY
    this.maxInteractiveQueuedPerSelector =
      options.maxInteractiveQueuedPerSelector ??
      RUNTIME_RPC_MAX_QUEUED_INTERACTIVE_CALLS_PER_SELECTOR
    this.maxInteractiveRetainedBytes =
      options.maxInteractiveRetainedBytes ?? Math.floor(maxRetainedBytes / 4)
    this.accounting = new RuntimeRpcCallQueueAccounting(
      options.onPressure,
      options.warningDepth,
      options.recoveredDepth
    )
  }

  enqueue<T>(
    selector: string,
    method: string,
    run: () => Promise<T>,
    retainedBytes = 0,
    signal?: AbortSignal,
    options: { lane?: RuntimeRpcCallLaneHint; joinKey?: string | null } = {}
  ): Promise<T> {
    if (signal?.aborted) {
      return Promise.reject(abortSignalReason(signal))
    }
    const lane = runtimeRpcCallLane(method, options.lane)
    // Same concurrency bound, counted apart from the selector's other calls; global caps still apply.
    const queueKey =
      lane !== 'interactive' && isLongWaitRuntimeMethod(method)
        ? `${selector}\u0000long-wait`
        : selector
    // A caller that can cancel keeps its own call, so another's abort never ends it.
    const joinKey = signal ? undefined : (options.joinKey ?? undefined)
    const joined = joinKey ? this.queues.get(queueKey)?.waiting.get(joinKey) : undefined
    if (joined) {
      this.accounting.joined(selector)
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: one join key is one method with one set of arguments, so the waiting call answers with this caller's T.
      return joined.settled as Promise<T>
    }
    const scope = this.admissionFailure(queueKey, lane, retainedBytes)
    if (scope) {
      this.accounting.rejected(selector, method, scope)
      return Promise.reject(new RuntimeRpcCallQueueOverloadError(scope))
    }

    const queue = this.getQueue(queueKey)
    const settled = new Promise<T>((resolve, reject) => {
      const call: AnyQueuedCall = {
        selector,
        method,
        ...(joinKey ? { joinKey } : {}),
        lane,
        retainedBytes,
        runAndSettle: () => {
          let work: Promise<T>
          try {
            work = run()
          } catch (error) {
            // Why: callers rely on queued work starting immediately, but sync
            // validation errors must still flow through the cleanup path.
            work = Promise.reject(error)
          }
          return work.then(resolve, reject)
        },
        reject,
        started: false,
        signal
      }
      queue.lanes[lane].push(call)
      if (lane !== 'interactive') {
        this.queuedCallCount += 1
      }
      this.retain(call, 1)
      this.accounting.queued(selector, method, lane)
      if (signal) {
        call.onAbort = () => this.cancelQueuedCall(queueKey, queue, call)
        signal.addEventListener('abort', call.onAbort, { once: true })
      }
      if (joinKey) {
        queue.waiting.set(joinKey, { call, settled: Promise.resolve() })
      }
    })
    const waiting = joinKey ? queue.waiting.get(joinKey) : undefined
    if (waiting) {
      waiting.settled = settled
    }
    this.pump(queueKey, queue)
    return settled
  }

  /** What one server's queue holds now, busiest methods first. */
  snapshot(selector: string): ReturnType<RuntimeRpcCallQueueAccounting['snapshot']> {
    return this.accounting.snapshot(selector)
  }

  private admissionFailure(
    queueKey: string,
    lane: RuntimeRpcCallLane,
    retainedBytes: number
  ): RuntimeRpcQueueOverloadScope | null {
    if (!Number.isSafeInteger(retainedBytes) || retainedBytes < 0) {
      return 'memory'
    }
    const lanes = this.queues.get(queueKey)?.lanes
    if (lane === 'interactive') {
      if ((lanes?.interactive.size ?? 0) >= this.maxInteractiveQueuedPerSelector) {
        return 'interactive'
      }
      return this.retainedInteractiveBytes + retainedBytes > this.maxInteractiveRetainedBytes
        ? 'memory'
        : null
    }
    if (this.queuedCallCount >= this.maxQueuedTotal) {
      return 'global'
    }
    if (
      (lanes?.foreground.size ?? 0) + (lanes?.background.size ?? 0) >=
      this.maxQueuedPerSelector
    ) {
      return 'selector'
    }
    return this.retainedCallBytes + retainedBytes > this.maxRetainedBytes ? 'memory' : null
  }

  /** Counts a call's inputs into (`1`) or out of (`-1`) its lane's byte budget. */
  private retain(call: AnyQueuedCall, direction: 1 | -1): void {
    const delta = direction * call.retainedBytes
    if (call.lane === 'interactive') {
      this.retainedInteractiveBytes = Math.max(0, this.retainedInteractiveBytes + delta)
    } else {
      this.retainedCallBytes = Math.max(0, this.retainedCallBytes + delta)
    }
  }

  private getQueue(queueKey: string): RuntimeCallQueue {
    let queue = this.queues.get(queueKey)
    if (!queue) {
      queue = {
        active: 0,
        backgroundActive: 0,
        interactiveActive: 0,
        lanes: {
          interactive: new RuntimeRpcCallFifo(),
          foreground: new RuntimeRpcCallFifo(),
          background: new RuntimeRpcCallFifo()
        },
        waiting: new Map()
      }
      this.queues.set(queueKey, queue)
    }
    return queue
  }

  private pump(queueKey: string, queue: RuntimeCallQueue): void {
    // Interactive calls first, in their own slots: bulk calls holding every slot cannot hold them.
    while (queue.interactiveActive < this.interactiveConcurrency) {
      const call = queue.lanes.interactive.take()
      if (!call) {
        break
      }
      this.start(queueKey, queue, call)
    }
    while (queue.active < this.concurrency) {
      let call = queue.lanes.foreground.take()
      if (!call && queue.backgroundActive < this.backgroundConcurrency) {
        call = queue.lanes.background.take()
      }
      if (!call) {
        break
      }
      this.queuedCallCount = Math.max(0, this.queuedCallCount - 1)
      this.start(queueKey, queue, call)
    }
  }

  private start(queueKey: string, queue: RuntimeCallQueue, call: AnyQueuedCall): void {
    call.started = true
    if (call.joinKey && queue.waiting.get(call.joinKey)?.call === call) {
      queue.waiting.delete(call.joinKey)
    }
    if (call.signal && call.onAbort) {
      call.signal.removeEventListener('abort', call.onAbort)
    }
    this.slots(queue, call, 1)
    this.accounting.started(call.selector, call.method, call.lane)
    // Why: runtime streams and worktree actions share transport capacity with
    // per-card status refreshes, so decorative calls must not stampede it.
    void call.runAndSettle().finally(() => {
      this.retain(call, -1)
      this.slots(queue, call, -1)
      this.accounting.finished(call.selector, call.method)
      this.settle(queueKey, queue)
    })
  }

  private slots(queue: RuntimeCallQueue, call: AnyQueuedCall, direction: 1 | -1): void {
    if (call.lane === 'interactive') {
      queue.interactiveActive = Math.max(0, queue.interactiveActive + direction)
      return
    }
    queue.active = Math.max(0, queue.active + direction)
    if (call.lane === 'background') {
      queue.backgroundActive = Math.max(0, queue.backgroundActive + direction)
    }
  }

  private settle(queueKey: string, queue: RuntimeCallQueue): void {
    if (queue.active === 0 && queue.interactiveActive === 0 && this.isEmpty(queue)) {
      this.queues.delete(queueKey)
      return
    }
    this.pump(queueKey, queue)
  }

  private cancelQueuedCall(queueKey: string, queue: RuntimeCallQueue, call: AnyQueuedCall): void {
    if (call.started || !call.signal || !queue.lanes[call.lane].remove(call)) {
      return
    }
    if (call.lane !== 'interactive') {
      this.queuedCallCount = Math.max(0, this.queuedCallCount - 1)
    }
    this.retain(call, -1)
    this.accounting.cancelled(call.selector, call.method, call.lane)
    call.reject(abortSignalReason(call.signal))
    this.settle(queueKey, queue)
  }

  private isEmpty(queue: RuntimeCallQueue): boolean {
    return (
      queue.lanes.interactive.size === 0 &&
      queue.lanes.foreground.size === 0 &&
      queue.lanes.background.size === 0
    )
  }
}
