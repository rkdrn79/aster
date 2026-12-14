import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'
import type { ResearchWaitObservation } from '../../shared/research/research-wait'
import { ResearchRunWaitPollParams } from '../../shared/rpc-contract/research-run-params'
import { normalizeCommandPositionals, parseArgs, specPaths, validateCommandAndFlags } from '../args'
import { HANDLER_COMMAND_KEYS } from '../dispatch'
import { formatCommandHelp } from '../help'
import { RuntimeClient, RuntimeClientError } from '../runtime-client'
import { RESEARCH_WAIT_COMMAND_SPECS, RESEARCH_WAIT_BACKGROUND_NOTE } from '../specs/research-wait'
import { RESEARCH_WAIT_HANDLERS } from './research-wait'

function item(id: string, patch: Partial<ResearchWaitObservation> = {}): ResearchWaitObservation {
  return {
    kind: 'job',
    id,
    name: null,
    host: null,
    phase: 'running',
    outcome: null,
    stateText: 'RUNNING',
    exitCode: null,
    elapsed: '00:10:00',
    reason: null,
    lastMetrics: null,
    logTail: [],
    error: null,
    ...patch
  }
}

const ended = (id: string, patch: Partial<ResearchWaitObservation> = {}) =>
  item(id, {
    phase: 'ended',
    outcome: 'succeeded',
    stateText: 'COMPLETED',
    exitCode: 0,
    elapsed: '01:02:03',
    ...patch
  })

let stdout = ''
let stderr = ''
const priorExitCode = process.exitCode

beforeEach(() => {
  stdout = ''
  stderr = ''
  process.exitCode = undefined
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    stdout += String(chunk)
    return true
  })
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    stderr += String(chunk)
    return true
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  process.exitCode = priorExitCode
})

type PollParams = z.infer<typeof ResearchRunWaitPollParams>
type Poll = (params: PollParams) => ResearchWaitObservation[] | Error

function run(argv: string[], poll: Poll) {
  const parsed = normalizeCommandPositionals(
    RESEARCH_WAIT_COMMAND_SPECS,
    parseArgs(argv, RESEARCH_WAIT_COMMAND_SPECS.flatMap(specPaths), RESEARCH_WAIT_COMMAND_SPECS)
  )
  validateCommandAndFlags(RESEARCH_WAIT_COMMAND_SPECS, parsed)
  const calls: { method: string; params: PollParams; timeoutMs?: number }[] = []
  const client = new RuntimeClient('/tmp/aster-wait-cli-unused', 1000, null, null)
  vi.spyOn(client, 'call').mockImplementation(async (method, params, options) => {
    const waitParams = ResearchRunWaitPollParams.parse(params)
    calls.push({ method, params: waitParams, timeoutMs: options?.timeoutMs })
    const answer = poll(waitParams)
    if (answer instanceof Error) {
      throw answer
    }
    return { id: 'r1', ok: true, result: { items: answer }, _meta: { runtimeId: 'rt' } }
  })
  const promise = RESEARCH_WAIT_HANDLERS['research wait']({
    flags: parsed.flags,
    client,
    cwd: '/work/paper',
    json: parsed.flags.has('json')
  })
  return { promise, calls }
}

describe('research wait command', () => {
  it('is routed, takes the new flags and tells the agent to run it in the background', () => {
    expect(HANDLER_COMMAND_KEYS.has('research wait')).toBe(true)
    const parsed = normalizeCommandPositionals(
      RESEARCH_WAIT_COMMAND_SPECS,
      parseArgs(
        ['research', 'wait', '--job', '1,2', '--any', '--timeout', '40m'],
        RESEARCH_WAIT_COMMAND_SPECS.flatMap(specPaths),
        RESEARCH_WAIT_COMMAND_SPECS
      )
    )
    expect(parsed.flags.get('any')).toBe(true)
    expect(parsed.flags.get('job')).toBe('1,2')
    expect(parsed.flags.get('timeout')).toBe('40m')
    const help = formatCommandHelp(RESEARCH_WAIT_COMMAND_SPECS[0])
    expect(help).toContain(RESEARCH_WAIT_BACKGROUND_NOTE)
    expect(help).toContain('run_in_background: true')
    expect(help).toContain('Claude-only')
    expect(help).toContain('--timeout defaults to 25m')
  })

  it('prints nothing until the end, then one summary, and exits 0', async () => {
    const { promise, calls } = run(['research', 'wait', '--job', '4242,4243'], (params) =>
      (params.jobs ?? []).map((id) => ended(id, { name: `train-${id}` }))
    )
    await promise
    expect(calls).toEqual([
      {
        method: 'researchRun.waitPoll',
        params: {
          jobs: ['4242', '4243'],
          project: undefined,
          server: undefined,
          cwd: '/work/paper'
        },
        timeoutMs: 120_000
      }
    ])
    expect(stdout).toBe(
      [
        'All 2 jobs ended: 2 succeeded.',
        'job 4242 train-4242: COMPLETED, exit 0, elapsed 01:02:03',
        'job 4243 train-4243: COMPLETED, exit 0, elapsed 01:02:03',
        ''
      ].join('\n')
    )
    expect(process.exitCode).toBeUndefined()
  })

  it('sends Runs with their project and host and exits 2 on a failure', async () => {
    const { promise, calls } = run(
      [
        'research',
        'wait',
        '--run',
        'lora-r16/seed-42',
        '--project',
        '/scratch/p',
        '--server',
        'gpu-1'
      ],
      (params) =>
        (params.runs ?? []).map((id) =>
          ended(id, {
            kind: 'run',
            outcome: 'failed',
            stateText: 'failed',
            exitCode: 1,
            logTail: ['Traceback']
          })
        )
    )
    await promise
    expect(calls[0].params).toEqual({
      runs: ['lora-r16/seed-42'],
      project: '/scratch/p',
      server: 'gpu-1',
      cwd: '/work/paper'
    })
    expect(stdout).toContain('The Run ended: 1 failed.')
    expect(stdout).toContain('    Traceback')
    expect(process.exitCode).toBe(2)
  })

  it('times out with exit 75 and the exact watch command', async () => {
    vi.useFakeTimers()
    const { promise, calls } = run(
      ['research', 'wait', '--job', '4242,4243', '--timeout', '10s', '--server', 'gpu-1'],
      (params) => (params.jobs ?? []).map((id) => (id === '4242' ? ended(id) : item(id)))
    )
    await vi.advanceTimersByTimeAsync(10_000)
    await promise
    expect(calls.map((call) => call.params.jobs)).toEqual([['4242', '4243'], ['4243']])
    expect(stdout).toContain('Still running after 10s: 1 of 2 jobs has not ended.')
    expect(stdout).toContain('job 4243: still running (RUNNING, elapsed 00:10:00)')
    expect(stdout).toContain('  aster research watch --job 4243 --on exit --server gpu-1')
    expect(process.exitCode).toBe(75)
  })

  it('prints one JSON object with --json', async () => {
    const { promise } = run(['research', 'wait', '--job', '4242', '--json'], (params) =>
      (params.jobs ?? []).map((id) => ended(id))
    )
    await promise
    const json = JSON.parse(stdout)
    expect(json.ok).toBe(true)
    expect(json.result).toMatchObject({
      outcome: 'done',
      exitCode: 0,
      timedOut: false,
      kind: 'job',
      mode: 'all',
      unfinished: [],
      handover: []
    })
    expect(json.result.items[0]).toMatchObject({ id: '4242', phase: 'ended', outcome: 'succeeded' })
  })

  it("fails at once on a job the host does not know, with the host's words", async () => {
    const { promise } = run(['research', 'wait', '--job', '4242'], (params) =>
      (params.jobs ?? []).map((id) =>
        item(id, { phase: 'missing', error: `SLURM does not know job ${id} on this host.` })
      )
    )
    await promise
    expect(stdout).toBe('')
    expect(stderr).toBe('Wait failed: SLURM does not know job 4242 on this host.\n')
    expect(process.exitCode).toBe(1)
  })

  it('keeps waiting through a failed read and gives up after five', async () => {
    vi.useFakeTimers()
    const { promise, calls } = run(
      ['research', 'wait', '--job', '4242'],
      () => new Error('the SSH host is not connected')
    )
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await promise
    expect(calls).toHaveLength(5)
    expect(stderr).toContain(
      'Could not read the job 5 times in a row: the SSH host is not connected'
    )
    expect(process.exitCode).toBe(1)
  })

  it('names the fix when the runtime is older than the command', async () => {
    const { promise } = run(
      ['research', 'wait', '--job', '4242'],
      () => new RuntimeClientError('method_not_found', 'Unknown method: researchRun.waitPoll')
    )
    await promise
    expect(stderr).toContain('older than `research wait`')
    expect(stderr).toContain('aster research watch')
    expect(process.exitCode).toBe(1)
  })

  it('refuses bad arguments before polling', async () => {
    for (const argv of [
      ['research', 'wait'],
      ['research', 'wait', '--job', '1', '--run', 'a/b'],
      ['research', 'wait', '--job', '1', '--all', '--any'],
      ['research', 'wait', '--job', 'x7'],
      ['research', 'wait', '--job', '1', '--timeout', 'soon']
    ]) {
      const { promise, calls } = run(argv, () => [])
      await expect(promise).rejects.toMatchObject({ code: 'invalid_argument' })
      expect(calls).toEqual([])
    }
  })
})
