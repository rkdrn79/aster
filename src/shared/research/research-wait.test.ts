import { describe, expect, it } from 'vitest'
import {
  formatResearchWaitDuration,
  formatResearchWaitElapsed,
  parseResearchWaitDuration,
  parseResearchWaitRequest,
  RESEARCH_WAIT_DEFAULT_TIMEOUT_MS,
  researchWaitDelayMs,
  researchWaitHandoverCommand,
  type ResearchWaitObservation
} from './research-wait'
import {
  formatResearchWaitSummary,
  researchWaitHandover,
  researchWaitJson
} from './research-wait-format'
import { runResearchWaitLoop, type ResearchWaitLoopDeps } from './research-wait-loop'

function job(id: string, patch: Partial<ResearchWaitObservation> = {}): ResearchWaitObservation {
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

const done = (id: string, patch: Partial<ResearchWaitObservation> = {}) =>
  job(id, {
    phase: 'ended',
    outcome: 'succeeded',
    stateText: 'COMPLETED',
    exitCode: 0,
    elapsed: '01:02:03',
    ...patch
  })

const failed = (id: string, patch: Partial<ResearchWaitObservation> = {}) =>
  done(id, {
    outcome: 'failed',
    stateText: 'FAILED',
    exitCode: 1,
    logTail: [
      'loading data',
      'Traceback (most recent call last):',
      'RuntimeError: CUDA out of memory'
    ],
    ...patch
  })

describe('research wait arguments', () => {
  it('reads durations as agents write them', () => {
    expect(parseResearchWaitDuration('90s')).toBe(90_000)
    expect(parseResearchWaitDuration('25m')).toBe(25 * 60_000)
    expect(parseResearchWaitDuration('2h')).toBe(7_200_000)
    expect(parseResearchWaitDuration('1h30m')).toBe(5_400_000)
    expect(parseResearchWaitDuration('1.5h')).toBe(5_400_000)
    expect(parseResearchWaitDuration('600')).toBe(600_000)
    expect(() => parseResearchWaitDuration('soon')).toThrow('--timeout takes a duration')
    expect(() => parseResearchWaitDuration('5 minutes')).toThrow('--timeout takes a duration')
    expect(formatResearchWaitDuration(25 * 60_000)).toBe('25m')
    expect(formatResearchWaitDuration(5_400_000)).toBe('1h30m')
    expect(formatResearchWaitDuration(90_000)).toBe('1m30s')
  })

  it('spells elapsed time as sacct does', () => {
    expect(formatResearchWaitElapsed(3_723_000)).toBe('01:02:03')
    expect(formatResearchWaitElapsed(90_061_000)).toBe('1-01:01:01')
  })

  it('backs off from 30 s to 120 s', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 40].map(researchWaitDelayMs)).toEqual([
      30_000, 30_000, 45_000, 68_000, 100_000, 120_000, 120_000, 120_000
    ])
  })

  it('takes one kind of target, a list of them and the default 25 minute timeout', () => {
    expect(parseResearchWaitRequest({ job: '4242, 4243,4242' })).toEqual({
      kind: 'job',
      ids: ['4242', '4243'],
      mode: 'all',
      timeoutMs: RESEARCH_WAIT_DEFAULT_TIMEOUT_MS
    })
    expect(
      parseResearchWaitRequest({
        run: 'lora-r16/seed-42,lora-r16/seed-43',
        any: true,
        timeout: '40m',
        server: 'my-cluster',
        project: '/scratch/me/paper'
      })
    ).toEqual({
      kind: 'run',
      ids: ['lora-r16/seed-42', 'lora-r16/seed-43'],
      mode: 'any',
      timeoutMs: 40 * 60_000,
      server: 'my-cluster',
      project: '/scratch/me/paper'
    })
  })

  it('refuses what cannot be waited on', () => {
    expect(() => parseResearchWaitRequest({})).toThrow('exactly one of --job')
    expect(() => parseResearchWaitRequest({ job: '1', run: 'a/b' })).toThrow('exactly one of --job')
    expect(() => parseResearchWaitRequest({ job: '1', all: true, any: true })).toThrow(
      '--all (wait for every item'
    )
    expect(() => parseResearchWaitRequest({ job: '1', project: '/p' })).toThrow(
      '--project goes with --run'
    )
    expect(() => parseResearchWaitRequest({ job: 'abc' })).toThrow('--job takes a SLURM job id')
    expect(() => parseResearchWaitRequest({ run: 'no-slash' })).toThrow('--run')
    expect(() => parseResearchWaitRequest({ job: '1', timeout: '1s' })).toThrow('--timeout must be')
    expect(() => parseResearchWaitRequest({ job: '1', timeout: '2d' })).toThrow('--timeout must be')
    expect(() =>
      parseResearchWaitRequest({ job: Array.from({ length: 101 }, (_, i) => i + 1).join(',') })
    ).toThrow('at most 100')
  })
})

describe('research wait handover', () => {
  const base = { cliName: 'aster' }
  it('names the same items as a sweep watch, one wake-up', () => {
    expect(
      researchWaitHandoverCommand({
        ...base,
        request: { kind: 'job', mode: 'all', server: 'my-cluster' },
        unfinished: ['4244', '4245']
      })
    ).toBe('aster research watch --job 4244,4245 --on all-exit --server my-cluster')
    expect(
      researchWaitHandoverCommand({
        ...base,
        request: { kind: 'run', mode: 'any', project: '/scratch/me/my paper' },
        unfinished: ['a/b', 'a/c']
      })
    ).toBe("aster research watch --run a/b,a/c --on any-exit --project '/scratch/me/my paper'")
    expect(
      researchWaitHandoverCommand({
        ...base,
        request: { kind: 'job', mode: 'any' },
        unfinished: ['4244']
      })
    ).toBe('aster research watch --job 4244 --on exit')
  })
})

function fakeDeps(script: (ids: readonly string[], call: number) => ResearchWaitObservation[]) {
  let clock = 1_000_000
  const sleeps: number[] = []
  const polled: (readonly string[])[] = []
  const deps: ResearchWaitLoopDeps = {
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms)
      clock += ms
    },
    poll: async (ids) => {
      polled.push(ids)
      return script(ids, polled.length)
    }
  }
  return { deps, sleeps, polled }
}

const request = (patch: Partial<Parameters<typeof runResearchWaitLoop>[0]> = {}) => ({
  kind: 'job' as const,
  ids: ['1', '2'],
  mode: 'all' as const,
  timeoutMs: 25 * 60_000,
  ...patch
})

describe('research wait loop', () => {
  it('waits for every item, polls only the unfinished ones, and exits 0 when all succeeded', async () => {
    const { deps, sleeps, polled } = fakeDeps((ids, call) =>
      ids.map((id) => ((id === '1' && call >= 2) || call >= 3 ? done(id) : job(id)))
    )
    const result = await runResearchWaitLoop(request(), deps)
    expect(result).toMatchObject({ outcome: 'done', exitCode: 0, timedOut: false, polls: 3 })
    expect(polled).toEqual([['1', '2'], ['1', '2'], ['2']])
    expect(sleeps).toEqual([30_000, 30_000])
    expect(result.items.map((item) => item.phase)).toEqual(['ended', 'ended'])
    expect(result.unfinished).toEqual([])
  })

  it('returns on the first end with --any and lists the rest as unfinished', async () => {
    const { deps } = fakeDeps((ids, call) =>
      ids.map((id) => (id === '2' && call >= 2 ? failed(id) : job(id)))
    )
    const result = await runResearchWaitLoop(request({ mode: 'any' }), deps)
    expect(result).toMatchObject({ outcome: 'done', exitCode: 2, polls: 2, unfinished: ['1'] })
  })

  it('exits 2 when something ended without succeeding', async () => {
    const { deps } = fakeDeps((ids) => ids.map((id) => (id === '1' ? done(id) : failed(id))))
    expect((await runResearchWaitLoop(request(), deps)).exitCode).toBe(2)
  })

  it('times out with 75, after one last poll at the deadline', async () => {
    const { deps, sleeps } = fakeDeps((ids) => ids.map((id) => job(id)))
    const result = await runResearchWaitLoop(request({ timeoutMs: 100_000 }), deps)
    expect(result).toMatchObject({ outcome: 'timeout', exitCode: 75, timedOut: true })
    expect(result.unfinished).toEqual(['1', '2'])
    expect(sleeps).toEqual([30_000, 30_000, 40_000])
    expect(result.elapsedMs).toBe(100_000)
  })

  it('stops at once when the first poll finds a job the host does not know', async () => {
    const { deps, polled } = fakeDeps((ids) =>
      ids.map((id) =>
        id === '2'
          ? job(id, { phase: 'missing', error: 'SLURM does not know job 2 on this host.' })
          : job(id)
      )
    )
    const result = await runResearchWaitLoop(request(), deps)
    expect(result).toMatchObject({
      outcome: 'error',
      exitCode: 1,
      error: 'SLURM does not know job 2 on this host.'
    })
    expect(polled).toHaveLength(1)
  })

  it('reads a job that later leaves the queue as ended, state unknown', async () => {
    const { deps } = fakeDeps((ids, call) =>
      ids.map((id) =>
        call === 1
          ? job(id)
          : job(id, { phase: 'missing', error: 'gone', accounting: false, stateText: 'gone' })
      )
    )
    const result = await runResearchWaitLoop(request({ ids: ['1'] }), deps)
    expect(result.exitCode).toBe(2)
    expect(result.items[0]).toMatchObject({
      phase: 'ended',
      outcome: 'unknown',
      reason: 'the job left the queue; this cluster keeps no accounting to say how it ended'
    })
  })

  it('keeps going through failed polls and gives up after five in a row', async () => {
    let calls = 0
    const { deps, sleeps } = fakeDeps(() => [])
    deps.poll = async () => {
      calls += 1
      throw new Error('ssh: connect to host gpu-1 timed out')
    }
    const result = await runResearchWaitLoop(request(), deps)
    expect(calls).toBe(5)
    expect(sleeps).toHaveLength(4)
    expect(result).toMatchObject({ outcome: 'error', exitCode: 1 })
    expect(result.error).toContain('5 times in a row')
    expect(result.error).toContain('ssh: connect to host gpu-1 timed out')
  })

  it('recovers from one failed poll', async () => {
    let calls = 0
    const { deps } = fakeDeps((ids) => ids.map((id) => done(id)))
    const poll = deps.poll
    deps.poll = async (ids) => {
      calls += 1
      if (calls === 1) {
        throw new Error('runtime restarting')
      }
      return poll(ids)
    }
    const result = await runResearchWaitLoop(request(), deps)
    expect(result).toMatchObject({ outcome: 'done', exitCode: 0, polls: 1 })
    expect(calls).toBe(2)
  })

  it('stops on an error no retry can change', async () => {
    const { deps } = fakeDeps(() => [])
    deps.poll = async () => {
      throw new Error('This runtime is older')
    }
    deps.isFatalPollError = () => true
    expect(await runResearchWaitLoop(request(), deps)).toMatchObject({
      outcome: 'error',
      error: 'This runtime is older'
    })
  })

  it('treats a Run that goes unreadable later as a failed read, not as ended', async () => {
    const { deps } = fakeDeps((ids, call) =>
      ids.map((id) =>
        call === 1
          ? job(id, { kind: 'run' })
          : job(id, { kind: 'run', phase: 'missing', error: 'No run.json' })
      )
    )
    const result = await runResearchWaitLoop(request({ kind: 'run', ids: ['a/b'] }), deps)
    expect(result.outcome).toBe('error')
    expect(result.error).toBe('No run.json')
  })
})

describe('research wait summary', () => {
  const run = (patch: Partial<ResearchWaitObservation> = {}) =>
    job('lora-r16/seed-42', {
      kind: 'run',
      phase: 'ended',
      outcome: 'succeeded',
      stateText: 'succeeded',
      exitCode: 0,
      elapsed: '00:45:12',
      lastMetrics: 'step 1000: loss=0.2, acc=0.91',
      ...patch
    })

  async function summarize(
    items: ResearchWaitObservation[],
    mode: 'all' | 'any',
    timeoutMs = 25 * 60_000
  ) {
    const wanted = request({
      kind: items[0].kind,
      ids: items.map((item) => item.id),
      mode,
      timeoutMs,
      server: 'my-cluster'
    })
    const { deps } = fakeDeps(() => items)
    const result = await runResearchWaitLoop(wanted, deps)
    return {
      text: formatResearchWaitSummary({ cliName: 'aster', request: wanted, result }),
      result,
      wanted
    }
  }

  it('prints one line per item with the log tail of what failed', async () => {
    const { text } = await summarize(
      [
        done('4242', { name: 'train-a', host: 'gpu-1' }),
        failed('4243', { name: 'train-b', host: 'gpu-1' })
      ],
      'all'
    )
    expect(text).toBe(
      [
        'All 2 jobs ended: 1 succeeded, 1 failed.',
        'job 4242 train-a (gpu-1): COMPLETED, exit 0, elapsed 01:02:03',
        'job 4243 train-b (gpu-1): FAILED, exit 1, elapsed 01:02:03',
        '  last log lines:',
        '    loading data',
        '    Traceback (most recent call last):',
        '    RuntimeError: CUDA out of memory'
      ].join('\n')
    )
  })

  it('shows a Run with its last metrics and a single item in the singular', async () => {
    const { text } = await summarize([run()], 'all')
    expect(text).toBe(
      'The Run ended: 1 succeeded.\nrun lora-r16/seed-42: succeeded, exit 0, elapsed 00:45:12 · last step 1000: loss=0.2, acc=0.91'
    )
  })

  it('lists unfinished items after the ended ones for --any', async () => {
    const { text } = await summarize([job('4242'), done('4243')], 'any')
    expect(text.split('\n')).toEqual([
      '1 of 2 jobs ended (1 succeeded); 1 still running.',
      'job 4243: COMPLETED, exit 0, elapsed 01:02:03',
      'job 4242: still running (RUNNING, elapsed 00:10:00)'
    ])
  })

  it('says still running on a timeout and hands over to the exact watch', async () => {
    const { text, result, wanted } = await summarize(
      [done('4242'), job('4243'), job('4244')],
      'all',
      60_000
    )
    expect(text.split('\n')).toEqual([
      'Still running after 1m: 2 of 3 jobs have not ended.',
      'job 4242: COMPLETED, exit 0, elapsed 01:02:03',
      'job 4243: still running (RUNNING, elapsed 00:10:00)',
      'job 4244: still running (RUNNING, elapsed 00:10:00)',
      '',
      'Hand it over to a watch, which keeps going after this command ends, then end your turn:',
      '  aster research watch --job 4243,4244 --on all-exit --server my-cluster',
      'Aster wakes you once when it fires.'
    ])
    expect(researchWaitHandover({ cliName: 'aster', request: wanted, result })).toEqual([
      'aster research watch --job 4243,4244 --on all-exit --server my-cluster'
    ])
  })

  it("shows a queued job with SLURM's reason", async () => {
    const { text } = await summarize(
      [job('4242', { phase: 'queued', stateText: 'PENDING', elapsed: null, reason: 'Priority' })],
      'all',
      30_000
    )
    expect(text).toContain('job 4242: still queued (PENDING, Priority)')
  })

  it('prints machine-readable facts with --json', async () => {
    const { result, wanted } = await summarize([failed('4243')], 'all')
    const json = researchWaitJson({ cliName: 'aster', request: wanted, result })
    expect(json).toMatchObject({
      outcome: 'done',
      exitCode: 2,
      timedOut: false,
      kind: 'job',
      mode: 'all',
      unfinished: [],
      handover: [],
      error: null
    })
    expect(json.items).toHaveLength(1)
  })

  it('reports a failed wait on one line', () => {
    const wanted = request()
    expect(
      formatResearchWaitSummary({
        cliName: 'aster',
        request: wanted,
        result: {
          outcome: 'error',
          exitCode: 1,
          kind: 'job',
          mode: 'all',
          timedOut: false,
          error: 'SLURM does not know job 2.',
          items: [],
          unfinished: [],
          elapsedMs: 0,
          polls: 1
        }
      })
    ).toBe('Wait failed: SLURM does not know job 2.')
  })
})
