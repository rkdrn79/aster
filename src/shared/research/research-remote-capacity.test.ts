import { describe, expect, it } from 'vitest'
import type { ResearchComputeSample, ResearchSlurmJob } from './research-compute-probe'
import {
  placementServerFromSample,
  summarizeResearchServerCapacity
} from './research-remote-capacity'

function sample(overrides: Partial<ResearchComputeSample> = {}): ResearchComputeSample {
  return {
    targetId: 't',
    capturedAt: '2026-12-14T10:00:00.000Z',
    status: 'ok',
    via: 'system-ssh',
    message: null,
    remoteUser: 'me',
    gpu: { status: 'missing', message: null, devices: [], processes: [] },
    slurm: {
      status: 'missing',
      message: null,
      version: null,
      jobs: [],
      queue: [],
      queueTruncated: false,
      nodes: []
    },
    resolvedWorkspacePaths: {},
    ...overrides
  }
}

const job = (jobId: string, state: string, startTime: string): ResearchSlurmJob => ({
  jobId,
  name: `job-${jobId}`,
  state,
  reason: null,
  partition: 'gpu',
  nodeCount: 1,
  nodes: null,
  gpuCount: 1,
  timeUsed: null,
  timeLimit: null,
  submitTime: null,
  startTime,
  workDir: null,
  command: null,
  comment: null
})

const device = (index: number, memoryUsedMiB: number, utilizationPercent = 0) => ({
  index,
  uuid: `GPU-${index}`,
  name: 'A100',
  memoryUsedMiB,
  memoryTotalMiB: 81_920,
  utilizationPercent,
  temperatureC: 40
})

describe('free GPUs on a host with nvidia-smi', () => {
  it('counts a GPU free only when nothing runs on it and its memory is idle', () => {
    const capacity = summarizeResearchServerCapacity(
      sample({
        gpu: {
          status: 'ok',
          message: null,
          devices: [device(0, 0), device(1, 40_000, 90), device(2, 5), device(3, 0, 0)],
          processes: [
            {
              pid: 9,
              gpuUuid: 'GPU-3',
              usedMemoryMiB: 10,
              user: 'x',
              elapsedSeconds: 5,
              cwd: null,
              command: null
            }
          ]
        }
      })
    )
    expect(capacity).toMatchObject({ slurm: false, gpusTotal: 4, gpusFree: 2, pendingJobs: null })
  })

  it('does not say 0 free for a host whose GPUs it could not read', () => {
    const capacity = summarizeResearchServerCapacity(sample())
    expect(capacity.gpusFree).toBeNull()
    expect(capacity.gpusTotal).toBeNull()
  })
})

describe('free GPUs and the queue on SLURM', () => {
  const slurm = {
    status: 'ok' as const,
    message: null,
    version: '23.11',
    jobs: [
      job('1', 'PD', '2026-12-14T13:00:00'),
      job('2', 'PD', '2026-12-14T12:00:00'),
      job('3', 'R', '2026-12-14T09:00:00')
    ],
    queue: [
      { user: 'a', state: 'PD', partition: 'gpu', gpuCount: 4 },
      { user: 'b', state: 'PD', partition: 'gpu', gpuCount: 2 },
      { user: 'c', state: 'R', partition: 'gpu', gpuCount: 8 }
    ],
    queueTruncated: false,
    nodes: [
      { name: 'n1', partition: 'gpu', state: 'mixed', gpuTypes: ['a100'], gpuTotal: 8, gpuUsed: 6 },
      {
        name: 'n1',
        partition: 'long',
        state: 'mixed',
        gpuTypes: ['a100'],
        gpuTotal: 8,
        gpuUsed: 6
      },
      { name: 'n2', partition: 'gpu', state: 'idle', gpuTypes: ['a100'], gpuTotal: 8, gpuUsed: 0 },
      {
        name: 'n3',
        partition: 'gpu',
        state: 'drained',
        gpuTypes: ['a100'],
        gpuTotal: 8,
        gpuUsed: 0
      },
      { name: 'n4', partition: 'gpu', state: 'down*', gpuTypes: ['a100'], gpuTotal: 8, gpuUsed: 0 },
      { name: 'cpu1', partition: 'cpu', state: 'idle', gpuTypes: [], gpuTotal: 0, gpuUsed: 0 }
    ]
  }

  it('sums free GPUs over usable nodes once each, and reads the queue', () => {
    const capacity = summarizeResearchServerCapacity(sample({ slurm }))
    expect(capacity).toMatchObject({
      slurm: true,
      gpusTotal: 32,
      gpusFree: 10,
      pendingJobs: 2,
      pendingGpus: 6,
      myNextStart: new Date('2026-12-14T12:00:00').toISOString()
    })
  })

  it('prefers the nodes over the login node, which has no GPU of its own', () => {
    const capacity = summarizeResearchServerCapacity(
      sample({ slurm, gpu: { status: 'missing', message: null, devices: [], processes: [] } })
    )
    expect(capacity.gpusTotal).toBe(32)
  })
})

describe('one row of the comparison', () => {
  it('writes the line the card and the dry run show', () => {
    const row = placementServerFromSample({
      name: 'ALPHA',
      targetId: 'alpha',
      home: true,
      chosen: false,
      sample: sample({
        slurm: {
          status: 'ok',
          message: null,
          version: '23',
          jobs: [],
          queue: [],
          queueTruncated: false,
          nodes: [
            { name: 'n', partition: 'g', state: 'allocated', gpuTypes: [], gpuTotal: 8, gpuUsed: 8 }
          ]
        }
      }),
      waitSeconds: 3 * 3600,
      budget: { maxGpus: 8, usedGpus: 6, availableGpus: 2 }
    })
    expect(row.line).toBe('ALPHA 0/8 free, ~3 h wait')
    expect(row).toMatchObject({ home: true, slurm: true, state: 'ok', budget: { maxGpus: 8 } })
  })

  it('marks an unreadable server unreachable with its reason, and no wait', () => {
    const row = placementServerFromSample({
      name: 'GAMMA',
      targetId: 'gamma',
      home: false,
      chosen: false,
      sample: sample({ status: 'error', message: 'Connection timed out' }),
      waitSeconds: 0,
      budget: null
    })
    expect(row).toMatchObject({
      state: 'unreachable',
      message: 'Connection timed out',
      waitSeconds: null,
      line: 'GAMMA not reachable'
    })
  })

  it('marks a Windows host unsupported', () => {
    const row = placementServerFromSample({
      name: 'Win',
      targetId: 'w',
      home: false,
      chosen: false,
      sample: sample({ status: 'unsupported-host' }),
      waitSeconds: null,
      budget: null
    })
    expect(row.state).toBe('unsupported')
  })
})
