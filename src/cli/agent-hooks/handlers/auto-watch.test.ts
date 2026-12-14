import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from '../agent-hook-harness.test-fixture'
import { readRecord } from '../hook-types'
import { normalizeStatus } from './auto-watch'
import { isPollerCall, statusPollOf } from './status-poll'

describe('status polls in a command', () => {
  it('finds the job, Run or log a Bash command reads', () => {
    const cases: [string, Record<string, string> | null][] = [
      ['squeue -j 123456 -h -o %T', { key: 'job:123456:squeue', job: '123456' }],
      ['squeue --job=77', { key: 'job:77:squeue', job: '77' }],
      ['sacct -j 123_4,123_5 --format=State', { key: 'job:123_4,123_5:sacct', job: '123_4,123_5' }],
      ['scontrol show job 99', { key: 'job:99:scontrol', job: '99' }],
      ['ssh alpha "squeue -j 31 -h"', { key: 'job:31:squeue', job: '31' }],
      ['timeout 20 ssh -o BatchMode=yes gamma squeue -j 32', { key: 'job:32:squeue', job: '32' }],
      [
        'aster research status --run lora-r16/seed-42 --json',
        { key: 'run:lora-r16/seed-42', run: 'lora-r16/seed-42' }
      ],
      [
        '/usr/local/bin/aster research status --run a/b --server my-cluster',
        { key: 'run:a/b', run: 'a/b', server: 'my-cluster' }
      ],
      ['node "$H" run show lora/seed-1', { key: 'run:lora/seed-1', run: 'lora/seed-1' }],
      [
        'tail -n 40 .aster/experiments/lora/runs/seed-42/stdout.log',
        { key: 'log:.aster/experiments/lora/runs/seed-42/stdout.log', run: 'lora/seed-42' }
      ],
      ['tail -20 slurm-555.out', { key: 'log:slurm-555.out', job: '555' }],
      ['tail -n 5 train.log', { key: 'log:train.log' }],
      ['cd /w && squeue -j 8 | tail -3', { key: 'job:8:squeue', job: '8' }],
      ['squeue --me', null],
      ['squeue -u alice', null],
      ['tail -f train.log', null],
      ['tail -n 5 notes.md', null],
      ['scontrol show node gpu01', null],
      ['aster research wait --job 5', null],
      ['ls -la', null]
    ]
    for (const [command, expected] of cases) {
      expect(statusPollOf(command), command).toEqual(expected)
    }
  })

  it('treats waiting commands as pollers, and ordinary work as not', () => {
    const poller = (command: string) =>
      isPollerCall(capturedInput('PostToolUse', 'Bash', { tool_input: { command } }))
    for (const command of [
      'squeue --me',
      'sleep 60',
      'watch -n 30 nvidia-smi',
      'aster research wait --job 5',
      'aster research watch --run a/b --on exit',
      'tail -n 5 slurm-4.out'
    ]) {
      expect(poller(command), command).toBe(true)
    }
    for (const command of ['ls', 'python plot.py', 'git status', 'cat results.json']) {
      expect(poller(command), command).toBe(false)
    }
    expect(isPollerCall(capturedInput('PostToolUse', 'Read'))).toBe(false)
    expect(
      isPollerCall(
        capturedInput('PostToolUse', 'Read', { tool_name: 'TaskOutput', tool_input: {} })
      )
    ).toBe(true)
  })

  it('drops timestamps and elapsed-time columns, nothing else', () => {
    const one = 'JOBID ST TIME NODES\n123 R 0:45 1\nobserved 2026-12-14T05:00:00.000Z'
    const two = 'JOBID ST TIME NODES\n123 R 1:17 1\nobserved 2026-12-14T05:01:30.250Z'
    expect(normalizeStatus(one)).toBe(normalizeStatus(two))
    expect(normalizeStatus('123 R 1-02:03:04')).toBe(normalizeStatus('123 R 0:01'))
    expect(normalizeStatus('123 PD 0:00')).not.toBe(normalizeStatus('123 R 0:00'))
  })
})

describe('auto-watch nudge', () => {
  let harness: HookHarness
  beforeEach(() => {
    harness = createHookHarness()
    harness.services.routing = () => []
    harness.services.rules = () => []
  })
  afterEach(() => harness.dispose())

  const poll = (command: string, stdout: string, extra: Record<string, unknown> = {}) =>
    capturedInput('PostToolUse', 'Bash', {
      tool_input: { command, ...extra },
      tool_response: { stdout, stderr: '', interrupted: false, isImage: false }
    })

  async function note(input: Record<string, unknown>, env?: Record<string, string>) {
    harness.clock.now += 60_000
    const out = readRecord(
      readRecord(JSON.parse((await harness.run(input, env)).stdout))?.hookSpecificOutput
    )
    return typeof out?.additionalContext === 'string' ? out.additionalContext : undefined
  }

  const squeue = (elapsed: string) =>
    `JOBID PARTITION NAME USER ST TIME NODES NODELIST(REASON)\n123456 gpu train me R ${elapsed} 1 node07`

  it('stays quiet at the first result and speaks at the second unchanged one, with the exact commands', async () => {
    const command = 'squeue -j 123456'
    expect(await note(poll(command, squeue('0:45')))).toBeUndefined()
    // Only the elapsed time differs: the status is unchanged.
    const second = await note(poll(command, squeue('1:50')))
    expect(second).toContain('Job 123456 has shown the same status 2 checks in a row')
    expect(second).toContain('`aster research wait --job 123456` with run_in_background: true')
    expect(second).toContain('`aster research watch --job 123456 --on exit`')
    expect(second).toContain('Then end your turn')
    expect(second).toContain('--server <name>')
    expect(second?.length).toBeLessThan(700)
    expect(await note(poll(command, squeue('2:55')))).toBeUndefined()
    expect(await note(poll(command, squeue('4:00')))).toContain('4 checks in a row')
    expect(await note(poll(command, squeue('5:05')))).toBeUndefined()
    expect(await note(poll(command, squeue('6:10')))).toBeUndefined()
  })

  it('starts over when the status changes, and keeps each job apart', async () => {
    expect(await note(poll('squeue -j 1', squeue('0:10')))).toBeUndefined()
    expect(await note(poll('squeue -j 2', squeue('0:10').replace('123456', '2')))).toBeUndefined()
    expect(await note(poll('squeue -j 1', squeue('0:20').replace(' R ', ' CG ')))).toBeUndefined()
    expect(await note(poll('squeue -j 1', squeue('0:30').replace(' R ', ' CG ')))).toContain(
      'Job 1 '
    )
  })

  it('names a Run with its server, and reads a Run log as that Run', async () => {
    const status = (at: string) =>
      `Run seed-42 on alpha: /w/.aster/experiments/lora/runs/seed-42\nRun execution: running per run.json at ${at}\nlast loss 0.41`
    const command = 'aster research status --run lora/seed-42 --server my-cluster'
    await note(poll(command, status('2026-12-14T05:00:00Z')))
    const second = await note(poll(command, status('2026-12-14T05:03:00Z')))
    expect(second).toContain('Run lora/seed-42 has shown the same status')
    expect(second).toContain('`aster research wait --run lora/seed-42 --server my-cluster`')
    expect(second).toContain(
      '`aster research watch --run lora/seed-42 --server my-cluster --on exit`'
    )

    const tail = 'tail -n 30 /w/.aster/experiments/lora/runs/seed-43/stdout.log'
    await note(poll(tail, 'step 100 loss 0.4'))
    expect(await note(poll(tail, 'step 100 loss 0.4'))).toContain('--run lora/seed-43')
    const slurm = 'tail -n 30 slurm-9001.out'
    await note(poll(slurm, 'epoch 3'))
    expect(await note(poll(slurm, 'epoch 3'))).toContain('wait --job 9001')
  })

  it('says nothing about a job that ended, a log it cannot map, a background call or a followed log', async () => {
    const done = 'JOBID ST\n123456 COMPLETED'
    await note(poll('sacct -j 123456', done))
    expect(await note(poll('sacct -j 123456', done))).toBeUndefined()
    await note(poll('squeue -j 5', 'JOBID ST'))
    expect(await note(poll('squeue -j 5', 'JOBID ST'))).toBeUndefined()
    await note(poll('aster research status --run a/b', 'Run execution: failed per run.json'))
    expect(
      await note(poll('aster research status --run a/b', 'Run execution: failed per run.json'))
    ).toBeUndefined()
    await note(poll('tail -n 5 train.log', 'x'))
    expect(await note(poll('tail -n 5 train.log', 'x'))).toBeUndefined()
    const background = poll('squeue -j 6', squeue('0:01').replace('123456', '6'), {
      run_in_background: true
    })
    await note(background)
    expect(await note(background)).toBeUndefined()
    await note(poll('tail -f slurm-7.out', 'x'))
    expect(await note(poll('tail -f slurm-7.out', 'x'))).toBeUndefined()
    const debugging = poll('squeue -j 8 # aster: allow-wait', 'JOBID ST\n8 R')
    await note(debugging)
    expect(await note(debugging)).toBeUndefined()
  })

  it('follows the loop switch and the Block job polling setting', async () => {
    const input = poll('squeue -j 123456', squeue('0:45'))
    await note(input)
    expect(
      await note(input, { ASTER_AGENT_HOOKS: 'compaction,trim,reread,hints,rules' })
    ).toBeUndefined()
    expect(await note(input, { ASTER_POLL_GUARD: '0' })).toBeUndefined()
    expect(await note(input)).toBeDefined()
  })

  it('starts nothing and writes nothing outside the session memory', async () => {
    const input = poll('squeue -j 123456', squeue('0:45'))
    await note(input)
    await note(input)
    expect(harness.asterCalls).toEqual([])
    expect(harness.notices).toEqual([])
  })
})
