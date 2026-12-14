import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendFile, chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import {
  isResearchJobWatch,
  researchRunWatchDocumentSchema
} from '../../shared/research/research-run-watch'
import type { ResearchWatchRuntime } from './research-run-watch-delivery'
import { advanceResearchJobWatch } from './research-job-watch-check'
import {
  cancelResearchRunWatch,
  createResearchRunWatch,
  listResearchRunWatches
} from './research-run-agent-api'
import { runResearchRunWatchPass, startResearchRunWatchService } from './research-run-watch-service'

const fixture = vi.hoisted(() => ({ directory: '' }))
vi.mock('../persistence/loading-store/user-data-path', () => ({
  getCanonicalUserDataPath: () => fixture.directory
}))

const prompts: { handle: string; text: string }[] = []
const notifications: string[] = []

const runtime: ResearchWatchRuntime = {
  getTerminalAgentStatus: async () => ({ isRunningAgent: true, status: 'idle' }),
  waitForTerminal: async () => ({ satisfied: true }),
  sendTerminalAgentPrompt: async (handle, text, options) => {
    await options.beforeWrite?.('pty-1')
    prompts.push({ handle, text })
    return { accepted: true }
  },
  resolveTerminalPane: () => ({ handle: 'term_reminted' }),
  dispatchPluginNotification: async ({ title }) => {
    notifications.push(title)
    return { delivered: true }
  }
}

let slurm = ''
let originalPath: string | undefined

/** Fake SLURM tools reading the job's state from files the test rewrites. */
async function installFakeSlurm(): Promise<void> {
  const bin = join(slurm, 'bin')
  await mkdir(bin, { recursive: true })
  const tools: Record<string, string> = {
    scontrol: `cat "${slurm}/scontrol"`,
    sacct: `cat "${slurm}/sacct"`,
    squeue: `cat "${slurm}/squeue" 2>/dev/null || true`
  }
  for (const [name, body] of Object.entries(tools)) {
    await writeFile(join(bin, name), `#!/bin/sh\n${body}\n`)
    await chmod(join(bin, name), 0o755)
  }
  originalPath = process.env.PATH
  process.env.PATH = `${bin}${delimiter}${process.env.PATH ?? ''}`
}

async function setJob(sacct: string, squeue = ''): Promise<void> {
  await writeFile(join(slurm, 'sacct'), sacct)
  await writeFile(join(slurm, 'squeue'), squeue)
}

const log = (): string => join(slurm, 'logs', 'train-4242.out')

// Why POSIX only: the fake tools are sh scripts and local job reads run `sh -c`.
const describePosix = describe.skipIf(process.platform === 'win32')

beforeEach(async () => {
  fixture.directory = await mkdtemp(join(tmpdir(), 'aster-job-watch-data-'))
  slurm = await mkdtemp(join(tmpdir(), 'aster-job-watch-slurm-'))
  await mkdir(join(slurm, 'logs'))
  await installFakeSlurm()
  await writeFile(
    join(slurm, 'scontrol'),
    `JobId=4242 JobName=train UserId=me(1) JobState=PENDING Reason=Priority WorkDir=${slurm} StdOut=${join(slurm, 'logs', '%x-%j.out')}\n`
  )
  await setJob('4242|PENDING|0:0|Unknown|Unknown|00:00:00\n', '4242|PENDING|Priority\n')
  await writeFile(log(), 'old Traceback before the watch\nloading data\n')
  prompts.length = 0
  notifications.length = 0
  // Why immediate: this file checks each wake-up's content as it fires; batching has its own tests.
  startResearchRunWatchService(() => runtime, { getWakeMode: () => 'immediate' })
})

afterEach(async () => {
  process.env.PATH = originalPath
  await rm(fixture.directory, { recursive: true, force: true })
  await rm(slurm, { recursive: true, force: true })
})

async function storedJobWatches() {
  const content = await readFile(join(fixture.directory, 'research', 'run-watches.json'), 'utf8')
  return researchRunWatchDocumentSchema
    .parse(JSON.parse(content))
    .watches.filter(isResearchJobWatch)
}

describePosix('research watch --job', () => {
  it('wakes the owner once with the end, exit, elapsed and last log lines', async () => {
    const created = await createResearchRunWatch({
      job: '4242',
      on: ['started', 'log:Traceback'],
      message: 'then run eval',
      owner: { terminalHandle: 'term_1', paneKey: 'tab:leaf' }
    })
    expect(created.watch).toMatchObject({
      kind: 'job',
      run: 'job 4242',
      host: 'local',
      projectPath: slurm,
      job: { jobId: '4242', name: 'train', stdoutPath: log() },
      owner: 'terminal term_1'
    })
    await runResearchRunWatchPass()
    // An old Traceback in stdout is not news, and a queued job has not started.
    expect(notifications).toEqual([])

    await setJob('4242|RUNNING|0:0|2026-12-01T00:00:00|Unknown|00:01:00\n')
    await appendFile(log(), 'epoch 1 loss 0.9\n')
    await runResearchRunWatchPass()
    expect(notifications).toEqual(['Job 4242 train: started'])
    expect(prompts).toHaveLength(1)
    expect(prompts[0].text).toContain('- started fired: the job is running since')

    await appendFile(log(), 'epoch 2 loss 0.5\nTraceback (most recent call last):\nKeyError: x')
    await setJob('4242|FAILED|1:0|2026-12-01T00:00:00|2026-12-01T01:02:03|01:02:03\n')
    await runResearchRunWatchPass()
    const [stored] = await storedJobWatches()
    expect(stored.state).toBe('done')
    expect(stored.fired.map((event) => [event.condition, event.implicit])).toEqual([
      ['started', false],
      ['log:Traceback', false],
      ['exit', true]
    ])
    expect(prompts).toHaveLength(2)
    expect(prompts[1].text).toBe(
      [
        `[Aster job watch ${created.watch.id}] SLURM job 4242 (train): FAILED, exit 1, elapsed 01:02:03`,
        '- log:Traceback fired: log line: Traceback (most recent call last):',
        '- the job ended, so this watch closed',
        `Last log lines (${log()}):`,
        '  loading data',
        '  epoch 1 loss 0.9',
        '  epoch 2 loss 0.5',
        '  Traceback (most recent call last):',
        '  KeyError: x',
        'Your note: then run eval'
      ].join('\n')
    )

    await runResearchRunWatchPass()
    expect(prompts).toHaveLength(2)
  })

  it('lists and cancels job watches beside Run watches', async () => {
    const created = await createResearchRunWatch({ job: '4242', on: ['exit'] })
    expect(created.warnings[0]).toContain('no Aster terminal or chat identity')
    expect((await listResearchRunWatches({ job: '4242' })).watches).toHaveLength(1)
    expect((await listResearchRunWatches({ job: '999' })).watches).toHaveLength(0)
    expect((await listResearchRunWatches({ run: 'exp/run' })).watches).toHaveLength(0)
    const cancelled = await cancelResearchRunWatch({ id: created.watch.id })
    expect(cancelled.watch.state).toBe('cancelled')
    expect((await listResearchRunWatches({})).watches).toHaveLength(0)
  })

  it('refuses an unknown job, both targets at once, and Run-only conditions', async () => {
    await setJob('')
    await writeFile(join(slurm, 'scontrol'), 'slurm_load_jobs error: Invalid job id specified\n')
    await expect(createResearchRunWatch({ job: '4242', on: ['exit'] })).rejects.toThrow(
      /SLURM does not know job 4242 on this host/
    )
    await expect(
      createResearchRunWatch({ job: '4242', run: 'exp/run', on: ['exit'] })
    ).rejects.toThrow(/exactly one of --run/)
    await expect(createResearchRunWatch({ job: '4242', on: ['metric:loss<1'] })).rejects.toThrow(
      /needs a Run's metrics/
    )
  })
})

describePosix('advancing a job watch', () => {
  it("ends with the file's own last lines even when the cursor lags far behind", async () => {
    await setJob('4242|RUNNING|0:0|a|Unknown|00:01:00\n')
    const created = await createResearchRunWatch({ job: '4242', on: ['exit'] })
    const watch = researchRunWatchDocumentSchema
      .parse(
        JSON.parse(await readFile(join(fixture.directory, 'research', 'run-watches.json'), 'utf8'))
      )
      .watches.find(isResearchJobWatch)
    if (!watch) {
      throw new Error('the job watch was not saved')
    }
    expect(watch.id).toBe(created.watch.id)
    const next = advanceResearchJobWatch(
      watch,
      {
        job: {
          jobId: '4242',
          state: 'timeout',
          rawState: 'TIMEOUT',
          exitCode: 0,
          signal: 15,
          startedAt: null,
          endedAt: null,
          elapsed: '04:00:00',
          reason: 'hit its time limit',
          source: 'sacct'
        },
        accounting: true,
        logSize: 50_000_000,
        logText: 'step 1\nstep 2\n',
        tailText:
          'ep 99\nstep 100 loss 0.12\nslurmstepd: error: *** JOB CANCELLED DUE TO TIME LIMIT ***'
      },
      256 * 1024,
      new Date().toISOString()
    )
    expect(next.state).toBe('done')
    expect(next.logTail).toEqual([
      'step 100 loss 0.12',
      'slurmstepd: error: *** JOB CANCELLED DUE TO TIME LIMIT ***'
    ])
    expect(next.fired).toEqual([expect.objectContaining({ condition: 'exit', implicit: false })])
  })
})
