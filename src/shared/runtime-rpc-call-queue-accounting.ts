// Counts a server's queued and running calls by method, so a queue that fills up says what filled
// it. One pressure event when the queue gets deep or first turns a call away, one when it drains:
// never one per call, so a flood cannot flood the trace too.

import type { RuntimeRpcCallLane } from './runtime-rpc-call-lanes'

export type RuntimeRpcQueueOverloadScope = 'selector' | 'global' | 'memory' | 'interactive'

export type RuntimeRpcQueueMethodCount = { method: string; queued: number; active: number }

export type RuntimeRpcQueuePressureEvent = {
  selector: string
  /** `depth`: the queue crossed the warning depth; `overload`: it first turned a call away;
   *  `recovered`: it drained after either. */
  reason: 'depth' | 'overload' | 'recovered'
  queued: number
  active: number
  interactiveQueued: number
  topMethods: RuntimeRpcQueueMethodCount[]
  rejectedMethod?: string
  scope?: RuntimeRpcQueueOverloadScope
  /** On `recovered`: how long the episode lasted, how deep it got, and what was turned away. */
  episodeMs?: number
  peakQueued?: number
  rejectedTotal?: number
  rejectedByMethod?: { method: string; count: number }[]
  /** Reads that shared a waiting identical read instead of queueing another copy. */
  joinedTotal?: number
}

export type RuntimeRpcQueuePressureListener = (event: RuntimeRpcQueuePressureEvent) => void

export const RUNTIME_RPC_QUEUE_WARNING_DEPTH = 128
/** An episode ends once the queue is this shallow again, so a queue hovering near the warning depth
 *  does not write one entry per call. */
export const RUNTIME_RPC_QUEUE_RECOVERED_DEPTH = 32
const TOP_METHODS = 8

type MethodCount = { queued: number; active: number }

type Episode = {
  startedAt: number
  peakQueued: number
  overloadReported: boolean
  joinedTotal: number
  rejectedTotal: number
  rejectedByMethod: Map<string, number>
}

type SelectorAccount = {
  methods: Map<string, MethodCount>
  queued: number
  active: number
  interactiveQueued: number
  episode: Episode | null
}

export class RuntimeRpcCallQueueAccounting {
  private readonly selectors = new Map<string, SelectorAccount>()

  constructor(
    private readonly onPressure?: RuntimeRpcQueuePressureListener,
    private readonly warningDepth = RUNTIME_RPC_QUEUE_WARNING_DEPTH,
    private readonly recoveredDepth = RUNTIME_RPC_QUEUE_RECOVERED_DEPTH,
    private readonly now: () => number = Date.now
  ) {}

  queued(selector: string, method: string, lane: RuntimeRpcCallLane): void {
    const account = this.account(selector)
    this.method(account, method).queued += 1
    account.queued += 1
    if (lane === 'interactive') {
      account.interactiveQueued += 1
    }
    if (account.episode) {
      account.episode.peakQueued = Math.max(account.episode.peakQueued, account.queued)
    } else if (account.queued >= this.warningDepth) {
      account.episode = this.startEpisode(account)
      this.emit(selector, { reason: 'depth' })
    }
  }

  /** A queued call starts running. */
  started(selector: string, method: string, lane: RuntimeRpcCallLane): void {
    const account = this.account(selector)
    const count = this.method(account, method)
    count.queued = Math.max(0, count.queued - 1)
    count.active += 1
    account.active += 1
    this.leaveQueue(selector, account, lane)
  }

  /** A queued call left without running (its caller gave up on it). */
  cancelled(selector: string, method: string, lane: RuntimeRpcCallLane): void {
    const account = this.account(selector)
    const count = this.method(account, method)
    count.queued = Math.max(0, count.queued - 1)
    this.leaveQueue(selector, account, lane)
    this.prune(selector, account, method, count)
  }

  finished(selector: string, method: string): void {
    const account = this.account(selector)
    const count = this.method(account, method)
    count.active = Math.max(0, count.active - 1)
    account.active = Math.max(0, account.active - 1)
    this.prune(selector, account, method, count)
  }

  /** A read shared a waiting identical one; counted toward the episode, if one is open. */
  joined(selector: string): void {
    const episode = this.selectors.get(selector)?.episode
    if (episode) {
      episode.joinedTotal += 1
    }
  }

  rejected(selector: string, method: string, scope: RuntimeRpcQueueOverloadScope): void {
    const account = this.account(selector)
    account.episode ??= this.startEpisode(account)
    const { episode } = account
    episode.rejectedTotal += 1
    episode.rejectedByMethod.set(method, (episode.rejectedByMethod.get(method) ?? 0) + 1)
    if (!episode.overloadReported) {
      episode.overloadReported = true
      this.emit(selector, { reason: 'overload', rejectedMethod: method, scope })
    }
    this.prune(selector, account, method, this.method(account, method))
  }

  /** What one server's queue holds now, busiest methods first. */
  snapshot(selector: string): Omit<RuntimeRpcQueuePressureEvent, 'reason'> {
    const account = this.selectors.get(selector)
    return {
      selector,
      queued: account?.queued ?? 0,
      active: account?.active ?? 0,
      interactiveQueued: account?.interactiveQueued ?? 0,
      topMethods: account ? topMethods(account.methods, TOP_METHODS) : []
    }
  }

  private leaveQueue(selector: string, account: SelectorAccount, lane: RuntimeRpcCallLane): void {
    account.queued = Math.max(0, account.queued - 1)
    if (lane === 'interactive') {
      account.interactiveQueued = Math.max(0, account.interactiveQueued - 1)
    }
    const { episode } = account
    if (episode && account.queued <= this.recoveredDepth) {
      account.episode = null
      this.emit(selector, {
        reason: 'recovered',
        episodeMs: this.now() - episode.startedAt,
        peakQueued: episode.peakQueued,
        rejectedTotal: episode.rejectedTotal,
        joinedTotal: episode.joinedTotal,
        rejectedByMethod: [...episode.rejectedByMethod]
          .map(([method, count]) => ({ method, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, TOP_METHODS)
      })
    }
  }

  private startEpisode(account: SelectorAccount): Episode {
    return {
      startedAt: this.now(),
      peakQueued: account.queued,
      overloadReported: false,
      joinedTotal: 0,
      rejectedTotal: 0,
      rejectedByMethod: new Map()
    }
  }

  private emit(
    selector: string,
    fields: Pick<RuntimeRpcQueuePressureEvent, 'reason'> & Partial<RuntimeRpcQueuePressureEvent>
  ): void {
    if (!this.onPressure) {
      return
    }
    try {
      this.onPressure({ ...this.snapshot(selector), ...fields })
    } catch {
      // A diagnostics sink that throws must never fail the call it is describing.
    }
  }

  private account(selector: string): SelectorAccount {
    let account = this.selectors.get(selector)
    if (!account) {
      account = { methods: new Map(), queued: 0, active: 0, interactiveQueued: 0, episode: null }
      this.selectors.set(selector, account)
    }
    return account
  }

  private method(account: SelectorAccount, method: string): MethodCount {
    let count = account.methods.get(method)
    if (!count) {
      count = { queued: 0, active: 0 }
      account.methods.set(method, count)
    }
    return count
  }

  private prune(selector: string, account: SelectorAccount, method: string, count: MethodCount) {
    if (count.queued === 0 && count.active === 0) {
      account.methods.delete(method)
    }
    if (account.methods.size === 0 && !account.episode) {
      this.selectors.delete(selector)
    }
  }
}

function topMethods(
  methods: ReadonlyMap<string, MethodCount>,
  limit: number
): RuntimeRpcQueueMethodCount[] {
  return [...methods]
    .map(([method, count]) => ({ method, queued: count.queued, active: count.active }))
    .sort((a, b) => b.queued - a.queued || b.active - a.active || a.method.localeCompare(b.method))
    .slice(0, limit)
}
