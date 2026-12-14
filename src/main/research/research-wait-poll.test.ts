import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { pollResearchWait } from './research-wait-poll'

const fixture = vi.hoisted(() => ({ directory: '' }))
vi.mock('../persistence/loading-store/user-data-path', () => ({
  getCanonicalUserDataPath: () => fixture.directory
}))

let slurm = ''
let project = ''
let runDir = ''
let originalPath: string | undefined

/** Fake SLURM tools reading what the test writes, as the job watch tests do. */
async function installFakeSlurm(): Promise<void> {
  const bin = join(slurm, 'bin')
  await mkdir(bin, { recursive: true })
  const tools: Record<string, string> = {
    scontrol: `cat "${slurm}/scontrol" 2>/dev/null || true`,
    sacct: `cat "${slurm}/sacct" 2>/dev/null || true`,
    squeue: `cat "${slurm}/squeue" 2>/dev/null || true`
  }
  for (const [name, body] of Object.entries(tools)) {
    await writeFile(join(bin, name), `#!/bin/sh\n${body}\n`)
    await chmod(join(bin, name), 0o755)
  }
  originalPath = process.env.PATH
  process.env.PATH = `${bin}${delimiter}${process.env.PATH ?? ''}`
}

async function setSlurm(sacct: string, squeue = '', scontrol?: string): Promise<void> {
  await writeFile(join(slurm, 'sacct'), sacct)
  await writeFile(join(slurm, 'squeue'), squeue)
  if (scontrol !== undefined) {
    await writeFile(join(slurm, 'scontrol'), scontrol)
  }
}

const scontrolLine = (id: string, name: string) =>
  `JobId=${id} JobName=${name} UserId=me(1) JobState=RUNNING Reason=None WorkDir=${slurm} StdOut=${join(slurm, 'logs', '%x-%j.out')}\n`

const describePosix = describe.skipIf(process.platform === 'win32')

beforeEach(async () => {
  fixture.directory = await mkdtemp(join(tmpdir(), 'aster-wait-data-'))
  slurm = await mkdtemp(join(tmpdir(), 'aster-wait-slurm-'))
  project = await mkdtemp(join(tmpdir(), 'aster-wait-project-'))
  await mkdir(join(slurm, 'logs'))
  await installFakeSlurm()
  runDir = join(project, 'research', 'experiments', 'lora-r16', 'runs', 'seed-42')
  await mkdir(runDir, { recursive: true })
  await writeFile(join(project, 'research', 'project.json'), '{"schemaVersion":1}')
})

afterEach(async () => {
  process.env.PATH = originalPath
  await rm(fixture.directory, { recursive: true, force: true })
  await rm(slurm, { recursive: true, force: true })
  await rm(project, { recursive: true, force: true })
})

describePosix('researchRun.waitPoll jobs', () => {
  it('reads every job with one SLURM read and learns names while SLURM still lists them', async () => {
    await setSlurm(
      '4242|RUNNING|0:0|2026-12-14T10:00:00|Unknown|00:10:00\n4243|PENDING|0:0|Unknown|Unknown|00:00:00\n',
      '4242|RUNNING|None\n4243|PENDING|Priority\n',
      scontrolLine('4242', 'train-a')
    )
    const { items } = await pollResearchWait({ jobs: ['4242', '4243'] })
    expect(items).toMatchObject([
      {
        kind: 'job',
        id: '4242',
        name: 'train-a',
        phase: 'running',
        outcome: null,
        stateText: 'RUNNING',
        exitCode: null,
        elapsed: '00:10:00'
      },
      { id: '4243', phase: 'queued', stateText: 'PENDING', exitCode: null }
    ])
  })

  it('reads a successful end without its log, and a failed one with the last five lines', async () => {
    await writeFile(
      join(slurm, 'logs', 'train-b-4244.out'),
      `${['one', 'two', 'three', 'four', 'five', 'six', 'Traceback (most recent call last):'].join('\n')}\n`
    )
    await setSlurm(
      '4243|COMPLETED|0:0|2026-12-14T10:00:00|2026-12-14T11:00:00|01:00:00\n4244|FAILED|1:0|2026-12-14T10:00:00|2026-12-14T10:20:00|00:20:00\n',
      '',
      scontrolLine('4244', 'train-b')
    )
    const { items } = await pollResearchWait({ jobs: ['4243', '4244'] })
    expect(items[0]).toMatchObject({
      id: '4243',
      phase: 'ended',
      outcome: 'succeeded',
      stateText: 'COMPLETED',
      exitCode: 0,
      elapsed: '01:00:00',
      logTail: []
    })
    expect(items[1]).toMatchObject({
      id: '4244',
      name: 'train-b',
      phase: 'ended',
      outcome: 'failed',
      stateText: 'FAILED',
      exitCode: 1,
      logTail: ['three', 'four', 'five', 'six', 'Traceback (most recent call last):']
    })
  })

  it('keeps the StdOut path from the poll before the end, so the tail is readable after scontrol forgets', async () => {
    await writeFile(join(slurm, 'logs', 'train-4250.out'), 'epoch 1\nCUDA out of memory\n')
    await setSlurm(
      '4250|RUNNING|0:0|2026-12-14T10:00:00|Unknown|00:01:00\n',
      '4250|RUNNING|None\n',
      scontrolLine('4250', 'train')
    )
    expect((await pollResearchWait({ jobs: ['4250'] })).items[0]).toMatchObject({
      phase: 'running',
      name: 'train'
    })
    // The job ended and scontrol no longer knows it.
    await setSlurm(
      '4250|OUT_OF_MEMORY|0:125|2026-12-14T10:00:00|2026-12-14T10:05:00|00:05:00\n',
      '',
      ''
    )
    const { items } = await pollResearchWait({ jobs: ['4250'] })
    expect(items[0]).toMatchObject({
      phase: 'ended',
      outcome: 'failed',
      stateText: 'OUT_OF_MEMORY',
      reason: 'ran out of memory',
      logTail: ['epoch 1', 'CUDA out of memory']
    })
  })

  it('reports cancelled and nonzero-exit completions as not succeeded', async () => {
    await setSlurm(
      '4260|CANCELLED by 1234|0:0|2026-12-14T10:00:00|2026-12-14T10:05:00|00:05:00\n4261|COMPLETED|2:0|2026-12-14T10:00:00|2026-12-14T10:05:00|00:05:00\n'
    )
    const { items } = await pollResearchWait({ jobs: ['4260', '4261'] })
    expect(items.map((item) => item.outcome)).toEqual(['cancelled', 'failed'])
  })

  it('says a job SLURM does not know is missing, with where to look', async () => {
    await setSlurm('', '')
    const { items } = await pollResearchWait({ jobs: ['9999'] })
    expect(items[0]).toMatchObject({ id: '9999', phase: 'missing', accounting: true })
    expect(items[0].error).toBe(
      'SLURM does not know job 9999 on this host. Check the id, or pass --server <name> for a job on another host.'
    )
  })

  it('reports an unknown host as unreadable items instead of failing the poll', async () => {
    const { items } = await pollResearchWait({ jobs: ['4242'], server: 'no-such-host-label' })
    expect(items[0]).toMatchObject({ phase: 'missing' })
    expect(items[0].error).toMatch(/no-such-host-label/)
  })

  it('refuses a request that names no target or two kinds', async () => {
    await expect(pollResearchWait({})).rejects.toThrow('exactly one of jobs or runs')
    await expect(pollResearchWait({ jobs: ['1'], runs: ['a/b'] })).rejects.toThrow(
      'exactly one of jobs or runs'
    )
  })
})

function manifest(state: string, extra: Record<string, unknown> = {}): string {
  return `${JSON.stringify({
    schemaVersion: 1,
    externalRunId: 'seed-42',
    execution: {
      state,
      reportedBy: 'manifest',
      observedAt: new Date().toISOString(),
      exitCode: state === 'failed' ? 1 : state === 'succeeded' ? 0 : null,
      source: 'aster-harness'
    },
    launch: {
      startedAt: '2026-12-14T10:00:00.000Z',
      finishedAt: state === 'running' ? null : '2026-12-14T10:45:12.000Z',
      durationMs: state === 'running' ? null : 2_712_000
    },
    ...extra
  })}\n`
}

describe('researchRun.waitPoll runs', () => {
  const metrics =
    '{"schemaVersion":1,"runId":"seed-42","step":1000,"split":"train","metrics":{"loss":0.2,"acc":0.91}}\n'

  it('reads a running Run with its last metrics', async () => {
    await writeFile(join(runDir, 'run.json'), manifest('running'))
    await writeFile(join(runDir, 'metrics.jsonl'), metrics)
    const { items } = await pollResearchWait({ runs: ['lora-r16/seed-42'], cwd: runDir })
    expect(items[0]).toMatchObject({
      kind: 'run',
      id: 'lora-r16/seed-42',
      phase: 'running',
      outcome: null,
      stateText: 'running',
      lastMetrics: 'step 1000: loss=0.2, acc=0.91',
      logTail: []
    })
    expect(items[0].elapsed).toMatch(/^\d{2,}:\d{2}:\d{2}$|^\d+-\d{2}:\d{2}:\d{2}$/)
  })

  it('reads a failed Run with its exit code, elapsed time and the last five log lines', async () => {
    await writeFile(join(runDir, 'run.json'), manifest('failed'))
    await writeFile(join(runDir, 'metrics.jsonl'), metrics)
    await writeFile(
      join(runDir, 'train.log'),
      `${['a', 'b', 'c', 'd', 'e', 'f', 'Traceback (most recent call last):'].join('\n')}\n`
    )
    const { items } = await pollResearchWait({ runs: ['lora-r16/seed-42'], cwd: runDir })
    expect(items[0]).toMatchObject({
      phase: 'ended',
      outcome: 'failed',
      stateText: 'failed',
      exitCode: 1,
      elapsed: '00:45:12',
      logTail: ['c', 'd', 'e', 'f', 'Traceback (most recent call last):']
    })
    expect(items[0].reason).toContain('Run execution failed (exit 1)')
  })

  it('reads a succeeded Run without a log tail', async () => {
    await writeFile(join(runDir, 'run.json'), manifest('succeeded'))
    await writeFile(join(runDir, 'train.log'), 'done\n')
    const { items } = await pollResearchWait({ runs: ['lora-r16/seed-42'], cwd: runDir })
    expect(items[0]).toMatchObject({
      phase: 'ended',
      outcome: 'succeeded',
      exitCode: 0,
      logTail: [],
      reason: null
    })
  })

  it('takes the end from a linked scheduler job when run.json has no outcome yet', async () => {
    await writeFile(
      join(runDir, 'run.json'),
      manifest('unknown', {
        job: {
          scheduler: 'slurm',
          jobId: '4242',
          host: 'gpu-1',
          state: 'timeout',
          observedAt: '2026-12-14T11:00:00.000Z',
          reason: 'hit its time limit',
          exitCode: null
        }
      })
    )
    const { items } = await pollResearchWait({ runs: ['lora-r16/seed-42'], cwd: runDir })
    expect(items[0]).toMatchObject({ phase: 'ended', outcome: 'failed' })
  })

  it('reports a Run with no run.json as missing, and one outside any project as unreadable', async () => {
    const empty = join(project, 'research', 'experiments', 'lora-r16', 'runs', 'seed-43')
    await mkdir(empty, { recursive: true })
    const none = await pollResearchWait({ runs: ['lora-r16/seed-43'], cwd: runDir })
    expect(none.items[0]).toMatchObject({ phase: 'missing' })
    expect(none.items[0].error).toContain('No run.json')
    const lost = await pollResearchWait({ runs: ['lora-r16/seed-42'], cwd: tmpdir() })
    expect(lost.items[0]).toMatchObject({ phase: 'missing' })
    expect(lost.items[0].error).toContain('No .aster/project.json')
  })
})
