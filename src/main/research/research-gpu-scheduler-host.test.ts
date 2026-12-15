import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { researchContentHash } from './attention/research-decision-binding'
import { RESEARCH_RECORD_CHANGED_CODE } from '../../shared/research/research-inbox'
import type { ResearchAttentionSignal } from '../../shared/research/research-inbox'
import type { ResearchGpuPolicy } from '../../shared/research/research-gpu-policy'
import { onResearchAttention } from './attention/research-attention-signals'

// The host schedulers of docs/ASTER-MAC-OFF.md D3, with the SLURM transport faked: orcad releases
// its own held jobs on a timer with the person's policy, the desktop leaves a host whose server
// does that to it, a job held for long raises one signal, and the person-only release or cancel
// acts on a job only while it is still held as they saw it.

const commands: string[] = []
let queue = ''
let policy: ResearchGpuPolicy
let orcad = true

vi.mock('./research-compute-transport', () => ({
  researchComputeRunsHere: (targetId: string) => targetId === 'local' && orcad,
  runResearchComputeCommand: vi.fn(async (_target: string, _dial: boolean, command: string) => {
    commands.push(command)
    if (command.startsWith('squeue')) {
      return { status: 'ok', via: 'local', stdout: queue }
    }
    return { status: 'ok', via: 'local', stdout: '' }
  })
}))
vi.mock('./research-gpu-policy-repository', () => ({
  readResearchGpuPolicy: vi.fn(async () => policy)
}))
vi.mock('./research-compute-links-repository', () => ({
  readResearchComputeLinks: vi.fn(async () => ({ links: [] }))
}))
const track = vi.fn(async () => undefined)
vi.mock('./research-slurm-run-links', () => ({
  trackLinkedResearchSlurmJobs: () => track()
}))
vi.mock('../ssh/ssh-host-platform-memo', () => ({ knownSshHostPlatform: () => null }))
// `researchGpu.status` names this server by the local target; there are no SSH targets in orcad.
vi.mock('./research-gpu-local-server', () => ({
  GPU_LIMITS_WHERE: '',
  localGpuServer: async () => ({ id: 'local', label: 'this server' }),
  missingGpuServerMessage: async () => 'no such server'
}))
vi.mock('../ssh/targets/ssh-target-registry', () => ({ listRegisteredSshTargets: () => [] }))

const scheduler = await import('./research-gpu-scheduler')
const held = await import('./research-gpu-held-signals')
const heldActions = await import('./research-gpu-held-actions')
const gpuStatus = await import('./research-gpu-agent-api')
const inboxHost = await import('./attention/research-inbox-host')

/** One squeue row in the field order the probe asks for (see parseSlurmJob). */
function job(input: {
  id: string
  state?: string
  reason?: string
  gpus?: number
  workDir?: string
  submitTime?: string
  comment?: string
}): string {
  return [
    input.id,
    'train',
    input.state ?? 'PD',
    input.reason ?? 'JobHeldUser',
    'gpu',
    '1',
    '',
    `gres/gpu=${String(input.gpus ?? 2)}`,
    '0:00',
    '1-00:00:00',
    input.submitTime ?? '2026-12-15T00:00:00',
    'N/A',
    input.workDir ?? '/home/me/proj',
    '/home/me/proj/run.sh',
    input.comment ?? 'aster:project=project%3Aalpha'
  ].join('\t')
}

const queueOf = (...rows: string[]): string => rows.map((row) => `${row}\t`).join('\n')

function budgetPolicy(autoRelease: boolean, maxGpus = 4): ResearchGpuPolicy {
  return {
    schemaVersion: 1,
    hosts: [{ targetId: 'local', maxGpus, autoRelease }],
    projects: [
      {
        targetId: 'local',
        projectKey: 'project:alpha',
        projectName: 'Alpha',
        maxGpus: null,
        priority: 'normal'
      }
    ]
  }
}

const releases = () => commands.filter((command) => command.startsWith('scontrol release'))

beforeEach(() => {
  commands.length = 0
  track.mockClear()
  orcad = true
  policy = budgetPolicy(true)
  queue = queueOf(job({ id: '101', gpus: 2 }), job({ id: '102', gpus: 2 }))
})

afterEach(() => {
  scheduler.stopResearchGpuDispatcherForTests()
  vi.useRealTimers()
})

describe('held jobs on the host', () => {
  it("releases the held jobs that fit under the person's limit, with no desktop", async () => {
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(releases()).toEqual(["scontrol release '101,102' 2>&1"])
  })

  it('releases only what fits: a job over the limit stays held', async () => {
    policy = budgetPolicy(true, 3)
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(releases()).toEqual(["scontrol release '101' 2>&1"])
  })

  it('releases nothing while the policy does not allow it, but still reads the queue', async () => {
    policy = budgetPolicy(false)
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(releases()).toEqual([])
  })

  it('releases on its schedule: held jobs are released every minute and linked jobs read every two', async () => {
    vi.useFakeTimers()
    scheduler.startResearchGpuDispatcher({ releaseEveryMs: 60_000, trackEveryMs: 120_000 })
    await vi.advanceTimersByTimeAsync(0)
    // One pass at start, then one a minute: the second finds a newly held job.
    expect(releases()).toHaveLength(1)
    queue = queueOf(job({ id: '103', gpus: 1 }))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(releases()).toContain("scontrol release '103' 2>&1")
    const trackedAfterOneMinute = track.mock.calls.length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(track.mock.calls.length).toBeGreaterThan(trackedAfterOneMinute)
  })

  it('reports itself as the release owner inside orcad only', () => {
    expect(scheduler.researchGpuReleaseOwnerHere('local')).toBe('host')
    orcad = false
    expect(scheduler.researchGpuReleaseOwnerHere('local')).toBeNull()
  })

  it('leaves a host to its own server when the server says it releases, and releases otherwise', async () => {
    orcad = false
    const owns = vi.fn(async () => true)
    scheduler.setResearchGpuHostReleaseCheck(owns)
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(owns).toHaveBeenCalledWith('local')
    expect(releases()).toEqual([])

    scheduler.setResearchGpuHostReleaseCheck(async () => false)
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(releases()).toEqual(["scontrol release '101,102' 2>&1"])
  })

  it('keeps the host busy only while it has held jobs it is to release', async () => {
    policy = budgetPolicy(true, 0)
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(held.researchGpuHeldJobsKeepHostBusy()).toBe(true)

    queue = ''
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(held.researchGpuHeldJobsKeepHostBusy()).toBe(false)

    policy = budgetPolicy(false, 0)
    queue = queueOf(job({ id: '104', gpus: 2 }))
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(held.researchGpuHeldJobsKeepHostBusy()).toBe(false)
  })
})

describe('a job held behind the budget', () => {
  const signals: ResearchAttentionSignal[] = []
  let off: () => void
  const submitted = Date.parse('2026-12-15T00:00:00')

  async function read(at: number): Promise<void> {
    const budget = await scheduler.readResearchGpuHostBudget('local', true)
    if (budget.status !== 'ok') {
      throw new Error('no queue')
    }
    held.noteHeldResearchGpuJobs('local', budget, at)
  }

  beforeEach(() => {
    signals.length = 0
    off = onResearchAttention((signal) => signals.push(signal))
    policy = budgetPolicy(true, 0)
  })
  afterEach(() => off())

  it('raises one high-urgency held-job signal once it has waited, and no more while it stays held', async () => {
    queue = queueOf(job({ id: '201', gpus: 2, submitTime: '2026-12-15T00:00:00' }))

    await read(submitted + 5 * 60_000)
    expect(signals).toEqual([])
    await read(submitted + held.HELD_SIGNAL_AFTER_MS + 1)
    await read(submitted + held.HELD_SIGNAL_AFTER_MS + 60_000)
    await read(submitted + 6 * 60 * 60_000)
    expect(signals).toEqual([
      {
        kind: 'held-job',
        project: '/home/me/proj',
        worktreeId: null,
        ref: { jobId: '201', gpus: 2, server: expect.any(String), project: 'Alpha' },
        title: 'Job 201 is held behind your GPU limits',
        urgency: 'high'
      }
    ])
  })

  it('raises the same signal resolved once the job is no longer held, so its card goes', async () => {
    queue = queueOf(job({ id: '201', gpus: 2, submitTime: '2026-12-15T00:00:00' }))
    await read(submitted + held.HELD_SIGNAL_AFTER_MS + 1)
    expect(signals).toHaveLength(1)

    // Released by someone else (or ended): the queue no longer lists it as held.
    queue = queueOf(job({ id: '201', state: 'R', reason: 'None' }))
    await read(submitted + held.HELD_SIGNAL_AFTER_MS + 120_000)
    await read(submitted + held.HELD_SIGNAL_AFTER_MS + 180_000)

    expect(signals).toHaveLength(2)
    expect(signals[1]).toMatchObject({
      kind: 'held-job',
      project: '/home/me/proj',
      ref: { jobId: '201', gpus: 2 },
      resolved: true
    })
  })

  it('resolves the card when the host itself releases the job, and says nothing about one nobody heard of', async () => {
    queue = queueOf(job({ id: '201', gpus: 2, submitTime: '2026-12-15T00:00:00' }))
    await read(submitted + held.HELD_SIGNAL_AFTER_MS + 1)
    // The limit is raised: the next pass releases it.
    policy = budgetPolicy(true, 8)
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(signals.filter((signal) => signal.resolved)).toHaveLength(1)

    signals.length = 0
    // A job submitted a moment ago and released on the next pass was never worth a card.
    const pad = (value: number): string => String(value).padStart(2, '0')
    const at = new Date()
    const justNow = `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`
    queue = queueOf(job({ id: '202', gpus: 2, submitTime: justNow }))
    policy = budgetPolicy(true, 8)
    await scheduler.dispatchAllHeldResearchGpuJobs()
    expect(releases()).toContain("scontrol release '202' 2>&1")
    expect(signals).toEqual([])
  })

  it('signals nothing on a desktop host, where the job’s folder is on another machine', async () => {
    queue = queueOf(job({ id: '202', gpus: 2, submitTime: '2026-12-15T00:00:00' }))
    const budget = await scheduler.readResearchGpuHostBudget('local', true)
    if (budget.status !== 'ok') {
      throw new Error('no queue')
    }
    orcad = false
    held.noteHeldResearchGpuJobs('local', budget, submitted + 3 * 60 * 60_000)
    expect(signals).toEqual([])
  })
})

describe('the person releases or cancels a held job', () => {
  const heldEntry = { jobId: '301', gpus: 2, project: 'Alpha' }

  beforeEach(() => {
    policy = budgetPolicy(false, 0)
    queue = queueOf(job({ id: '301', gpus: 2 }))
  })

  it('releases a job that is still held as the person saw it, and resolves its card', async () => {
    const result = await heldActions.actOnHeldResearchGpuJob('release', {
      jobId: '301',
      expectedHash: researchContentHash(heldEntry)
    })
    expect(result).toMatchObject({ jobId: '301', action: 'release' })
    expect(releases()).toEqual(["scontrol release '301' 2>&1"])
  })

  it('releases with the inbox card’s own hash: the card and `researchGpu.status` hash one entry', async () => {
    // The card as the inbox lists it, from the signal the host raised for the held job.
    const signals: ResearchAttentionSignal[] = []
    const off = onResearchAttention((signal) => signals.push(signal))
    const budget = await scheduler.readResearchGpuHostBudget('local', true)
    if (budget.status !== 'ok') {
      throw new Error('no queue')
    }
    held.noteHeldResearchGpuJobs(
      'local',
      budget,
      Date.parse('2026-12-15T00:00:00') + held.HELD_SIGNAL_AFTER_MS + 1
    )
    off()
    const signal = signals[0]
    expect(signal?.kind).toBe('held-job')
    const [card] = inboxHost.signalInboxItems(
      [
        {
          key: '301',
          kind: 'held-job',
          worktreeId: 'repo-1::/home/me/proj',
          ref: signal?.ref ?? {},
          title: signal?.title ?? '',
          at: '2026-12-15T00:00:00.000Z'
        }
      ],
      { worktreeId: 'repo-1::/home/me/proj', projectName: 'proj' }
    )
    expect(card?.kind).toBe('held-job')

    // `researchGpu.status` lists the entry the card must hash.
    const status = await gpuStatus.readResearchGpuAgentStatus({})
    const listed = status.servers[0]?.heldJobs
    expect(listed).toEqual([heldEntry])
    expect(card?.contentHash).toBe(researchContentHash(listed?.[0]))

    // List, then release with the card's hash: it goes through.
    await heldActions.actOnHeldResearchGpuJob('release', {
      jobId: '301',
      expectedHash: card?.contentHash
    })
    expect(releases()).toEqual(["scontrol release '301' 2>&1"])
  })

  it('refuses a stale card hash: the job was resubmitted with other GPUs since it was listed', async () => {
    const stale = researchContentHash(heldEntry)
    queue = queueOf(job({ id: '301', gpus: 4 }))
    await expect(
      heldActions.actOnHeldResearchGpuJob('release', { jobId: '301', expectedHash: stale })
    ).rejects.toMatchObject({ code: RESEARCH_RECORD_CHANGED_CODE })
    await expect(
      heldActions.actOnHeldResearchGpuJob('cancel', { jobId: '301', expectedHash: stale })
    ).rejects.toMatchObject({ code: RESEARCH_RECORD_CHANGED_CODE })
    expect(releases()).toEqual([])
    expect(commands.some((command) => command.startsWith('scancel'))).toBe(false)
  })

  it('tells the inbox the job is no longer held once the person acted on it', async () => {
    const signals: ResearchAttentionSignal[] = []
    const off = onResearchAttention((signal) => signals.push(signal))
    try {
      const budget = await scheduler.readResearchGpuHostBudget('local', true)
      if (budget.status !== 'ok') {
        throw new Error('no queue')
      }
      held.noteHeldResearchGpuJobs(
        'local',
        budget,
        Date.parse('2026-12-15T00:00:00') + held.HELD_SIGNAL_AFTER_MS + 1
      )
      await heldActions.actOnHeldResearchGpuJob('cancel', { jobId: '301' })
    } finally {
      off()
    }
    expect(signals.map((signal) => [signal.kind, signal.resolved ?? false])).toEqual([
      ['held-job', false],
      ['held-job', true]
    ])
  })

  it('cancels a held job with scancel, for this user only', async () => {
    await heldActions.actOnHeldResearchGpuJob('cancel', { jobId: '301' })
    expect(commands.at(-1)).toBe(`scancel --user="$(id -un)" '301' 2>&1`)
  })

  it('refuses a job that changed after it was listed, and releases nothing', async () => {
    await expect(
      heldActions.actOnHeldResearchGpuJob('release', {
        jobId: '301',
        expectedHash: researchContentHash({ ...heldEntry, gpus: 8 })
      })
    ).rejects.toMatchObject({ code: RESEARCH_RECORD_CHANGED_CODE })
    expect(releases()).toEqual([])
  })

  it('never releases twice: a job that is no longer held is refused', async () => {
    queue = queueOf(job({ id: '301', state: 'R', reason: 'None' }))
    await expect(
      heldActions.actOnHeldResearchGpuJob('release', { jobId: '301' })
    ).rejects.toMatchObject({
      code: RESEARCH_RECORD_CHANGED_CODE
    })
    await expect(
      heldActions.actOnHeldResearchGpuJob('cancel', { jobId: '999' })
    ).rejects.toMatchObject({
      code: RESEARCH_RECORD_CHANGED_CODE
    })
    expect(releases()).toEqual([])
    expect(commands.some((command) => command.startsWith('scancel'))).toBe(false)
  })

  it('leaves a job that is not an Aster held job alone: another job of the user is not listed as held', async () => {
    queue = queueOf(job({ id: '301', comment: '' }))
    await expect(
      heldActions.actOnHeldResearchGpuJob('cancel', { jobId: '301' })
    ).rejects.toMatchObject({
      code: RESEARCH_RECORD_CHANGED_CODE
    })
  })

  it('refuses on a desktop: held jobs there are released from Compute', async () => {
    orcad = false
    await expect(heldActions.actOnHeldResearchGpuJob('release', { jobId: '301' })).rejects.toThrow(
      /Compute on this computer/
    )
  })
})
