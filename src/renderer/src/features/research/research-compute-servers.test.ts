import { describe, expect, it } from 'vitest'
import type { ResearchComputeSample } from '../../../../shared/research/research-compute-probe'
import {
  remoteRunServerKey,
  researchComputeServerGpus,
  researchComputeServerRows
} from './research-compute-servers'

function sample(overrides: Partial<ResearchComputeSample> = {}): ResearchComputeSample {
  return {
    targetId: 't',
    capturedAt: '2026-12-14T09:00:00.000Z',
    status: 'ok',
    via: 'connection',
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

function slurmSample(): ResearchComputeSample {
  return sample({
    slurm: {
      status: 'ok',
      message: null,
      version: 'slurm 23.11',
      jobs: [],
      queueTruncated: false,
      queue: [
        { user: 'a', state: 'PD', partition: 'gpu', gpuCount: 4 },
        { user: 'b', state: 'PD', partition: 'gpu', gpuCount: 1 },
        { user: 'c', state: 'R', partition: 'gpu', gpuCount: 8 }
      ],
      nodes: [
        {
          name: 'n1',
          partition: 'gpu',
          state: 'mixed',
          gpuTypes: ['a100'],
          gpuTotal: 8,
          gpuUsed: 5
        },
        {
          name: 'n2',
          partition: 'gpu',
          state: 'down*',
          gpuTypes: ['a100'],
          gpuTotal: 8,
          gpuUsed: 0
        }
      ]
    }
  })
}

const host = (targetId: string, label: string, selected: boolean, connected = false) => ({
  targetId,
  label,
  connected,
  selected
})

describe('researchComputeServerGpus', () => {
  it('counts what the scheduler has not allocated on nodes that take jobs, and who waits', () => {
    expect(researchComputeServerGpus(slurmSample())).toEqual({
      free: 3,
      total: 16,
      pendingJobs: 2,
      slurm: true
    })
  })

  it('falls back to devices with no compute process when there is no scheduler', () => {
    const devices = [0, 1, 2, 3].map((index) => ({
      index,
      uuid: `GPU-${index}`,
      name: 'A100',
      memoryUsedMiB: null,
      memoryTotalMiB: null,
      utilizationPercent: null,
      temperatureC: null
    }))
    const processes = [
      {
        pid: 1,
        gpuUuid: 'GPU-0',
        usedMemoryMiB: null,
        user: null,
        elapsedSeconds: null,
        cwd: null,
        command: null
      },
      {
        pid: 2,
        gpuUuid: 'GPU-0',
        usedMemoryMiB: null,
        user: null,
        elapsedSeconds: null,
        cwd: null,
        command: null
      }
    ]
    expect(
      researchComputeServerGpus(
        sample({ gpu: { status: 'ok', message: null, devices, processes } })
      )
    ).toEqual({ free: 3, total: 4, pendingJobs: null, slurm: false })
  })

  it('has nothing to count on a host with no GPU, or one that was not reached', () => {
    expect(researchComputeServerGpus(sample())).toBeNull()
    expect(researchComputeServerGpus(sample({ status: 'error', message: 'timeout' }))).toBeNull()
  })
})

describe('researchComputeServerRows', () => {
  it('lists every registered server, read or not, with what each sample says', () => {
    const rows = researchComputeServerRows({
      hosts: [
        host('a', 'Beta', true, true),
        host('b', 'GAMMA', true),
        host('c', 'Lab box', false),
        host('d', 'Odd', true),
        host('e', 'Old', true),
        host('f', 'ALPHA', true),
        host('g', 'Slow', true)
      ],
      samples: {
        a: slurmSample(),
        b: sample({ status: 'not-connected', message: 'Not connected' }),
        d: sample({ status: 'unsupported-host', message: 'Windows' }),
        e: sample({ status: 'error', message: 'ssh: connect timed out' })
      },
      pending: new Set(['f']),
      remoteRuns: new Map([['beta', 2]])
    })
    expect(rows.map((row) => [row.label, row.state, row.read])).toEqual([
      ['Beta', 'reachable', true],
      ['GAMMA', 'not-connected', true],
      ['Lab box', 'not-read', false],
      ['Odd', 'unsupported', true],
      ['Old', 'unreachable', true],
      ['ALPHA', 'reading', true],
      ['Slow', 'waiting', true]
    ])
    expect(rows[0]).toMatchObject({ gpus: { free: 3, total: 16 }, remoteRuns: 2 })
    expect(rows[2]).toMatchObject({ gpus: null, remoteRuns: 0, message: null })
    expect(rows[4]?.message).toBe('ssh: connect timed out')
  })

  it('does not show a stale sample of a server that is no longer read', () => {
    const [row] = researchComputeServerRows({
      hosts: [host('a', 'Beta', false)],
      samples: { a: slurmSample() },
      pending: new Set(),
      remoteRuns: new Map()
    })
    expect(row).toMatchObject({ state: 'not-read', gpus: null })
  })

  it('matches the server a Run names however it is cased', () => {
    expect(remoteRunServerKey(' Beta ')).toBe('beta')
    const [row] = researchComputeServerRows({
      hosts: [host('a', 'Beta', false)],
      samples: {},
      pending: new Set(),
      remoteRuns: new Map([[remoteRunServerKey('BETA'), 1]])
    })
    expect(row?.remoteRuns).toBe(1)
  })
})
