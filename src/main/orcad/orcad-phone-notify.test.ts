// Why: a server pushes "Run ended" from two places, the overview poll and workstream B's Run-end
// lane (a SLURM job that timed out, results returned from another server). Both must reach one
// batcher under one key, so a single end is a single push (docs/ASTER-MAC-OFF.md D3, D4).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrcaRuntimeRpcServer } from '../runtime/runtime-rpc'
import type { OrcadRuntimeCleanup } from './orcad-runtime-lifetime'
import type {
  PhoneNotifyMessage,
  PhoneNotifyRunEnd
} from '../runtime/phone-notify/phone-notify-messages'

// Why throw: orcad's bundle must never reach Electron (build-orcad.mjs refuses it).
vi.mock('electron', () => {
  throw new Error('orcad must not import electron')
})

const REPO = { id: 'repo-1', path: '/work/lora', displayName: 'lora' }
const WORKTREE = 'repo-1::/work/lora'

type HostState = {
  sent: unknown[]
  onRunEnded: ((run: PhoneNotifyRunEnd) => void) | null
}
const host = vi.hoisted((): HostState => ({ sent: [], onRunEnded: null }))

vi.mock('../agent-hooks/agent-hook-notice-delivery', () => ({
  installAgentHookNoticeDelivery: vi.fn()
}))
vi.mock('../research/attention/research-attention', () => ({
  startResearchAttention: () => ({}),
  startPausedRemoteRunNotes: () => () => {},
  startResearchAttentionPushes: () => () => {}
}))
vi.mock('../runtime/phone-notify/phone-notify-files', () => ({
  loadOrCreateVapidKeys: () => ({})
}))
vi.mock('../runtime/phone-notify/phone-notify-subscription-store', () => ({
  PhoneNotifySubscriptionStore: class {}
}))
vi.mock('../runtime/phone-notify/phone-notify-service', () => ({
  PhoneNotifyService: class {
    activeSubscriptions(): unknown[] {
      return [{ deviceId: 'phone-a' }]
    }
    async notifyMessage(message: PhoneNotifyMessage): Promise<void> {
      host.sent.push(message)
    }
    async notifyDispatched(): Promise<void> {}
    stop(): void {}
  }
}))
vi.mock('../runtime/phone-notify/phone-notify-run-watch', () => ({
  PhoneNotifyRunWatch: class {
    constructor(options: { onRunEnded: (run: PhoneNotifyRunEnd) => void }) {
      host.onRunEnded = options.onRunEnded
    }
    start(): void {}
    stop(): void {}
  }
}))

const { startOrcadPhoneNotify } = await import('./orcad-phone-notify')
const { publishResearchRunEnd, resetResearchRunEndEventsForTests } =
  await import('../research/workers/research-run-end-events')

const POLL_SEEN: PhoneNotifyRunEnd = {
  worktreeId: WORKTREE,
  experiment: 'main',
  experimentName: 'Main',
  run: 'seed-1',
  runName: 'seed 1',
  state: 'failed'
}

/** A stand-in for a host class that has only the members the code under test reaches. */
function standIn<T>(members: object): T {
  return Object.assign(Object.create(null), members)
}

function start(): () => void {
  const cleanups: OrcadRuntimeCleanup[] = []
  startOrcadPhoneNotify({
    runtime: standIn<OrcaRuntimeService>({
      onNotificationDispatched: () => () => {},
      listVisibleRepos: () => [REPO]
    }),
    rpc: standIn<OrcaRuntimeRpcServer>({ getDeviceRegistry: () => ({ getDevice: () => ({}) }) }),
    userDataPath: '/unused',
    registerCleanup: (cleanup) => cleanups.push(cleanup)
  })
  return () => cleanups.forEach((cleanup) => void cleanup({ failed: false }))
}

describe('orcad phone push for a Run that ends', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    host.sent = []
    host.onRunEnded = null
    resetResearchRunEndEventsForTests()
  })
  afterEach(() => {
    vi.useRealTimers()
    resetResearchRunEndEventsForTests()
  })

  it('pushes a Run end the Run-end lane publishes', async () => {
    const stop = start()
    await publishResearchRunEnd({
      project: REPO.path,
      experiment: 'main',
      run: 'main/seed-1',
      state: 'failed',
      jobState: 'timeout',
      reason: null,
      source: 'slurm',
      endedAt: '2026-12-15T02:00:00.000Z'
    })
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    expect(host.sent).toHaveLength(1)
    expect(host.sent[0]).toMatchObject({
      // The lane carries ids only, so the title is the Run's id.
      payload: { title: 'seed-1', target: { kind: 'run', worktreeId: WORKTREE, run: 'seed-1' } }
    })
    stop()
  })

  it('gives one push when the poll and the lane both see the same end', async () => {
    const stop = start()
    host.onRunEnded?.(POLL_SEEN)
    await publishResearchRunEnd({
      project: REPO.path,
      experiment: 'main',
      run: 'main/seed-1',
      state: 'failed',
      jobState: null,
      reason: null,
      source: 'manifest',
      endedAt: '2026-12-15T02:00:00.000Z'
    })
    // A second emitter seeing the same end (the lane dedupes it) and the poll again.
    await publishResearchRunEnd({
      project: REPO.path,
      experiment: 'main',
      run: 'main/seed-1',
      state: 'failed',
      jobState: null,
      reason: null,
      source: 'slurm',
      endedAt: '2026-12-15T02:00:01.000Z'
    })
    host.onRunEnded?.(POLL_SEEN)
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    expect(host.sent).toHaveLength(1)
    stop()
  })

  it('stops listening to the lane when the host shuts the push down', async () => {
    const stop = start()
    stop()
    await publishResearchRunEnd({
      project: REPO.path,
      experiment: 'main',
      run: 'main/seed-2',
      state: 'succeeded',
      jobState: null,
      reason: null,
      source: 'manifest',
      endedAt: '2026-12-15T02:00:00.000Z'
    })
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    expect(host.sent).toHaveLength(0)
  })
})
