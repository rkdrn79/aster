// Virtual-time pieces for runtime-queue-flood-repro.ts: a clock that runs promise chains between
// timer events, a server with per-method latency, and one server's call queue, either the 1.4.4
// queue (taken from git) or the current one, with depth sampled for the report.

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

type TimerEvent = { at: number; seq: number; fire: () => void }

export class VirtualClock {
  now = 0
  private seq = 0
  private readonly heap: TimerEvent[] = []

  at(at: number, fire: () => void): void {
    const heap = this.heap
    heap.push({ at, seq: this.seq++, fire })
    let index = heap.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (before(heap[parent]!, heap[index]!)) {
        break
      }
      ;[heap[parent], heap[index]] = [heap[index]!, heap[parent]!]
      index = parent
    }
  }

  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => this.at(this.now + Math.max(0, ms), resolve))
  }

  /** Calls `fire` every `ms` from `start` until the run ends. */
  every(ms: number, fire: () => void, start = ms): void {
    const tick = (at: number): void =>
      this.at(at, () => {
        fire()
        tick(at + ms)
      })
    tick(start)
  }

  async run(until: number): Promise<void> {
    while (this.heap.length > 0 && this.heap[0]!.at <= until) {
      const event = this.pop()
      this.now = event.at
      event.fire()
      // Every promise chain the event released runs before the next timer fires.
      await new Promise((resolve) => setImmediate(resolve))
    }
    this.now = until
  }

  private pop(): TimerEvent {
    const heap = this.heap
    const top = heap[0]!
    const last = heap.pop()!
    if (heap.length > 0) {
      heap[0] = last
      let index = 0
      for (;;) {
        const left = index * 2 + 1
        const right = left + 1
        let next = index
        if (left < heap.length && before(heap[left]!, heap[next]!)) {
          next = left
        }
        if (right < heap.length && before(heap[right]!, heap[next]!)) {
          next = right
        }
        if (next === index) {
          break
        }
        ;[heap[next], heap[index]] = [heap[index]!, heap[next]!]
        index = next
      }
    }
    return top
  }
}

function before(a: TimerEvent, b: TimerEvent): boolean {
  return a.at < b.at || (a.at === b.at && a.seq < b.seq)
}

/** Seeded, so both runs see the same latencies. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export type ServerProfile = { name: string; rttMs: number; workScale: number; bytesPerMs: number }

const WORK_MS: Record<string, number> = {
  'files.stat': 25,
  'files.readDir': 40,
  'files.read': 40,
  'researchWorkers.list': 120,
  'researchProposals.list': 80,
  'researchProject.read': 90,
  'researchProject.runRead': 60,
  'agentSession.send': 25,
  'agentSession.history': 50
}

/** How long one call takes on this server: a round trip, the host's work, and the bytes back. */
export function serviceMs(profile: ServerProfile, random: () => number, method: string): number {
  const bytes = method === 'files.readChunk' ? 384 * 1024 : 2048
  const work = (WORK_MS[method] ?? 30) * profile.workScale
  return (profile.rttMs + work + bytes / profile.bytesPerMs) * (0.7 + random() * 0.6)
}

type Enqueue = (
  selector: string,
  method: string,
  run: () => Promise<unknown>,
  retainedBytes?: number,
  signal?: AbortSignal,
  options?: { joinKey?: string | null }
) => Promise<unknown>

/** The 1.4.4 queue, from git, beside stubs for the two modules it imports. */
export async function loadReleasedQueue(
  repoRoot: string,
  commit: string
): Promise<{
  enqueue: Enqueue
}> {
  const dir = mkdtempSync(join(tmpdir(), 'aster-queue-1.4.4-'))
  mkdirSync(dir, { recursive: true })
  const source = execFileSync('git', ['show', `${commit}:src/shared/runtime-rpc-call-queue.ts`], {
    cwd: repoRoot,
    encoding: 'utf8'
  })
  writeFileSync(join(dir, 'runtime-rpc-call-queue.ts'), source)
  writeFileSync(
    join(dir, 'abort-signal-reason.ts'),
    "export const abortSignalReason = (signal: AbortSignal): Error => signal.reason instanceof Error ? signal.reason : new Error('aborted')\n"
  )
  writeFileSync(
    join(dir, 'remote-runtime-memory-limits.ts'),
    'export const REMOTE_RUNTIME_MAX_PREPARED_RPC_BYTES = 32 * 1024 * 1024\n'
  )
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the file is the released queue module, whose pool class has this enqueue.
  const module = (await import(pathToFileURL(join(dir, 'runtime-rpc-call-queue.ts')).href)) as {
    RuntimeRpcCallQueuePool: new () => { enqueue: Enqueue }
  }
  const pool = new module.RuntimeRpcCallQueuePool()
  rmSync(dir, { recursive: true, force: true })
  return { enqueue: (...args) => pool.enqueue(...args) }
}

type Sample = { at: number; queued: number; byMethod: Map<string, number> }

/** Counts calls the queue accepted and has not started, by method, from the calls' own runs. */
export class DepthMeter {
  queued = 0
  readonly byMethod = new Map<string, number>()
  peak: Sample = { at: 0, queued: 0, byMethod: new Map() }
  readonly samples: Sample[] = []

  accepted(method: string): void {
    this.queued += 1
    this.byMethod.set(method, (this.byMethod.get(method) ?? 0) + 1)
  }

  started(method: string): void {
    this.queued -= 1
    this.byMethod.set(method, (this.byMethod.get(method) ?? 0) - 1)
  }

  sample(at: number): void {
    const sample = { at, queued: this.queued, byMethod: new Map(this.byMethod) }
    this.samples.push(sample)
    if (sample.queued > this.peak.queued) {
      this.peak = sample
    }
  }
}
