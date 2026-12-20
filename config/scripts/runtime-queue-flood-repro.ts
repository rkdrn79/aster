/**
 * Reproduces the 1.4.4 chat-send outage (`runtime_rpc_queue_overloaded`): one paired server's call
 * queue filled past 256 calls and turned away sends and their checks. It replays, in virtual time,
 * the calls the desktop makes for one large research project on one server, through the 1.4.4
 * queue with the 1.4.4 call patterns ("before") and through the current queue with the current
 * patterns ("after"), and prints queue depth, refusals and send latency for both.
 *
 * The project: Figures open (40 figures, 20 plots, 60 other images), an Experiment of 400 Runs
 * whose sweep adds 10 Runs per catalog pass, a rebuttal followed by its page and a workbench chat,
 * a figure in the editor with three variants, a 40 MB paper PDF rebuilt every 2 minutes with its
 * SyncTeX, four projects in the sidebar, and a person sending a chat message every 20 s.
 *
 * Run: pnpm exec tsx config/scripts/runtime-queue-flood-repro.ts [--minutes 10]
 */
import { resolve } from 'node:path'
import process from 'node:process'
import { mapWithConcurrency } from '../../src/shared/map-with-concurrency'
import { PrioritySemaphore } from '../../src/shared/priority-semaphore'
import { runtimeRpcCallJoinKey } from '../../src/shared/runtime-rpc-call-join'
import { RuntimeRpcCallQueuePool } from '../../src/shared/runtime-rpc-call-queue'
import {
  DepthMeter,
  VirtualClock,
  loadReleasedQueue,
  seededRandom,
  serviceMs,
  type ServerProfile
} from './runtime-queue-flood-sim'

const BASE_COMMIT = 'b77972de43'
const SERVER = 'server-a'
const minutes = Number(process.argv[process.argv.indexOf('--minutes') + 1]) || 10
const PROFILES: ServerProfile[] = [
  { name: 'typical link (80 ms round trip)', rttMs: 80, workScale: 1, bytesPerMs: 6000 },
  { name: 'slow link (250 ms, busy disk)', rttMs: 250, workScale: 3, bytesPerMs: 2000 }
]

/** `queue-only`: the current queue under the 1.4.4 call patterns, to show what each layer does. */
type Mode = 'before' | 'queue-only' | 'after'
type Result = {
  peak: number
  peakTop: string
  secondsOver128: number
  secondsAtCap: number
  refused: Map<string, number>
  joined: number
  sends: number[]
  sendsRefused: number
}

const FEATURES = ['figures', 'results', 'rebuttal', 'editor', 'pdf', 'ledger'] as const
type Feature = (typeof FEATURES)[number]

async function simulate(
  mode: Mode,
  profile: ServerProfile,
  on: ReadonlySet<Feature> = new Set(FEATURES)
): Promise<Result> {
  const clock = new VirtualClock()
  const random = seededRandom(1405)
  const meter = new DepthMeter()
  const refused = new Map<string, number>()
  let joined = 0
  const released = mode === 'before' ? await loadReleasedQueue(resolve('.'), BASE_COMMIT) : null
  const pool = new RuntimeRpcCallQueuePool()
  const after = mode === 'after'

  /** One renderer call through main's queue, as `callRuntimeEnvironment` makes it. */
  const call = async (method: string, params: unknown = {}): Promise<void> => {
    let ran = false
    const run = async (): Promise<void> => {
      ran = true
      if (released) {
        meter.started(method)
      }
      await clock.sleep(serviceMs(profile, random, method))
    }
    const options = { joinKey: runtimeRpcCallJoinKey(method, params, 15_000) }
    const settled = released
      ? released.enqueue(SERVER, method, run)
      : pool.enqueue(SERVER, method, run, 0, undefined, options)
    if (released) {
      meter.accepted(method)
    }
    try {
      await settled
      // Answered without running: it shared an identical read that was still waiting.
      if (!ran) {
        joined += 1
      }
    } catch (error) {
      if (released && !ran) {
        meter.started(method)
      }
      refused.set(method, (refused.get(method) ?? 0) + 1)
      throw error
    }
  }
  const quiet = (method: string, params?: unknown): Promise<void> =>
    call(method, params).catch(() => undefined)
  const all = (items: number, method: string, key: (index: number) => unknown, limit: number) =>
    after
      ? mapWithConcurrency(
          Array.from({ length: items }, (_, i) => i),
          limit,
          (i) => quiet(method, key(i))
        )
      : Promise.all(Array.from({ length: items }, (_, i) => quiet(method, key(i))))

  /** 1.4.4: a timer that fires whatever is running. Now: one pass at a time, a floor on a server,
   *  and twice a slow pass's length before the next. */
  const poll = (localMs: number, pass: () => Promise<unknown>, floor = true): void => {
    if (!after) {
      clock.every(localMs, () => void pass())
      return
    }
    let running = false
    let readyAt = 0
    clock.every(floor ? Math.max(localMs, 10_000) : localMs, () => {
      if (running || clock.now < readyAt) {
        return
      }
      running = true
      const startedAt = clock.now
      void pass().finally(() => {
        running = false
        readyAt = clock.now + Math.min(60_000, 2 * (clock.now - startedAt))
      })
    })
  }
  // A whole small text file: stat, its block, stat again; a refused step ends the read.
  const readText = (path: string): Promise<void> =>
    call('files.stat', { path })
      .then(() => call('files.readChunk', { path }))
      .then(() => call('files.stat', { path }))
      .catch(() => undefined)

  // Figures list: 3 folder reads, then a stat per listed file (330), the manuscript and published/.
  const figuresPass = async (): Promise<void> => {
    await Promise.all(['work', 'src', 'paper'].map((dir) => quiet('files.readDir', { dir })))
    await all(330, 'files.stat', (i) => ({ figure: i }), 4)
    await Promise.all([quiet('files.stat', { manuscript: true }), quiet('files.readDir', { p: 1 })])
  }
  // 1.4.4 already read a server's Figures list every 10 s, not every 3 s.
  if (on.has('figures')) {
    poll(after ? 3000 : 10_000, figuresPass)
  }

  // Results rows: every Run's config, again whenever the sweep adds Runs (1.4.4), or only new ones.
  let runs = 400
  let readRuns = 0
  const configPass = async (): Promise<void> => {
    const from = after ? readRuns : 0
    readRuns = runs
    const read = (i: number): Promise<void> => readText(`runs/${from + i}/config.json`)
    const count = runs - from
    await (after
      ? mapWithConcurrency(
          Array.from({ length: count }, (_, i) => i),
          4,
          read
        )
      : Promise.all(Array.from({ length: count }, (_, i) => read(i))))
  }
  if (on.has('results')) {
    clock.at(20_000, () => void configPass())
  }
  if (on.has('results')) {
    clock.every(
      30_000,
      () => {
        void quiet('researchProject.read', { project: 1 })
        runs += 10
        void configPass()
      },
      50_000
    )
  }

  // A rebuttal followed by its page and a workbench chat: a folder read and ten stats per check.
  for (const view of on.has('rebuttal') ? [0, 1] : []) {
    void view
    poll(3000, () =>
      Promise.all([
        quiet('files.readDir', { rebuttal: 1 }),
        all(10, 'files.stat', (i) => ({ r: i }), 10)
      ])
    )
  }
  // The open figure: its follow, and its variant strip with three variants.
  if (on.has('editor')) {
    poll(2000, () => quiet('files.stat', { scene: 1 }), false)
  }
  if (on.has('editor')) {
    poll(2500, async () => {
      await quiet('files.readDir', { variants: 1 })
      for (const v of [0, 1, 2]) {
        await readText(`variant-${v}`)
      }
    })
  }
  // The paper PDF (105 blocks, 4 at a time) and its SyncTeX (16 blocks), on open and per build.
  const chunks = new PrioritySemaphore(after ? 6 : 1_000)
  const readBlocks = (count: number, file: string) =>
    mapWithConcurrency(
      Array.from({ length: count }, (_, i) => i),
      4,
      async (i) => {
        const release = await chunks.acquire(0)
        await quiet('files.readChunk', { file, i }).finally(release)
      }
    )
  if (on.has('pdf')) {
    clock.every(
      120_000,
      () => {
        void readBlocks(105, 'main.pdf')
        void readBlocks(16, 'main.synctex.gz')
      },
      1_000
    )
  }
  // Four sidebar projects' worker ledgers, every 15 s, one read at a time each.
  for (const project of on.has('ledger') ? [0, 1, 2, 3] : []) {
    let reading = false
    clock.every(15_000, () => {
      if (reading) {
        return
      }
      reading = true
      void quiet('researchWorkers.list', { project }).finally(() => (reading = false))
    })
  }

  // The person: a message every 20 s from 30 s in. Latency is from send to the host's answer.
  const sends: number[] = []
  let sendsRefused = 0
  clock.every(
    20_000,
    () => {
      const startedAt = clock.now
      void call('agentSession.send', { message: startedAt }).then(
        () => sends.push(clock.now - startedAt),
        () => (sendsRefused += 1)
      )
    },
    30_000
  )

  // 1.4.4 has no accounting, so its depth is counted from the calls; the current queue's own.
  clock.every(250, () => {
    if (released) {
      return meter.sample(clock.now)
    }
    const snapshot = pool.snapshot(SERVER)
    const byMethod = new Map(snapshot.topMethods.map((entry) => [entry.method, entry.queued]))
    meter.queued = snapshot.queued
    meter.sample(clock.now)
    meter.samples.at(-1)!.byMethod = byMethod
    if (meter.peak.at === clock.now) {
      meter.peak.byMethod = byMethod
    }
  })
  await clock.run(minutes * 60_000)
  const over = (depth: number) => meter.samples.filter((s) => s.queued >= depth).length / 4
  const peakTop = [...meter.peak.byMethod]
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([method, count]) => `${method} ${count}`)
    .join(', ')
  return {
    peak: meter.peak.queued,
    peakTop,
    secondsOver128: over(128),
    secondsAtCap: over(256),
    refused,
    joined,
    sends,
    sendsRefused
  }
}

function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length
    ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))]!)
    : 0
}

async function main(): Promise<void> {
  for (const profile of PROFILES) {
    console.log(`\n== ${profile.name}, ${minutes} virtual minutes ==`)
    for (const mode of ['before', 'queue-only', 'after'] as const) {
      const r = await simulate(mode, profile)
      const refusedTotal = [...r.refused.values()].reduce((sum, count) => sum + count, 0)
      const refusedTop = [...r.refused].sort((a, b) => b[1] - a[1]).slice(0, 3)
      console.log(
        `${mode.padEnd(10)} peak queued ${String(r.peak).padStart(4)} (${r.peakTop}) | ` +
          `≥128 for ${r.secondsOver128}s, at cap ${r.secondsAtCap}s | refused ${refusedTotal}${
            refusedTop.length ? ` (${refusedTop.map(([m, c]) => `${m} ${c}`).join(', ')})` : ''
          }${
            mode === 'before' ? '' : ` | joined ${r.joined}`
          } | sends ${r.sends.length + r.sendsRefused}: refused ${r.sendsRefused}, ` +
          `p50 ${percentile(r.sends, 0.5)} ms, p95 ${percentile(r.sends, 0.95)} ms, max ${percentile(r.sends, 1)} ms`
      )
    }
    // Which 1.4.4 view does it alone: the same run with one feature at a time.
    for (const feature of FEATURES) {
      const r = await simulate('before', profile, new Set([feature]))
      const refusedTotal = [...r.refused.values()].reduce((sum, count) => sum + count, 0)
      console.log(
        `  1.4.4 ${feature.padEnd(8)} alone: peak queued ${String(r.peak).padStart(4)}, ` +
          `≥128 for ${r.secondsOver128}s, refused ${refusedTotal}, sends refused ${r.sendsRefused}`
      )
    }
  }
}

void main()
