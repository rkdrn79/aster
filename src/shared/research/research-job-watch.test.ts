import { describe, expect, it } from 'vitest'
import {
  describeResearchJobState,
  evaluateResearchJobWatch,
  type ResearchJobWatchObservation
} from './research-job-watch'
import {
  completeLogLines,
  expandSlurmFilenamePattern,
  normalizeResearchWatchJobId,
  parseResearchJobCheckOutput,
  parseResearchJobFactsOutput,
  researchJobTailLines
} from './research-job-watch-slurm'
import type { ResearchWatchJobState } from './research-run-watch'
import {
  assertResearchWatchConditionsFit,
  formatResearchWatchCondition,
  parseResearchWatchConditions
} from './research-run-watch-conditions'
import type { ResearchSlurmJobObservation } from './research-slurm-accounting'

const T0 = '2026-12-01T00:00:00.000Z'
const at = (minutes: number): string => new Date(Date.parse(T0) + minutes * 60_000).toISOString()

// Real shapes: `scontrol show job -o`, then `id -un`, then sacct -P and squeue as the tracker reads them.
const SCONTROL =
  'JobId=4242 JobName=train lora UserId=alice(1001) GroupId=alice(1001) JobState=RUNNING Reason=None ' +
  'Dependency=(null) RunTime=00:10:00 TimeLimit=1-00:00:00 WorkDir=/data/me/proj ' +
  'StdErr=/data/me/proj/logs/%x-%j.err StdIn=/dev/null StdOut=/data/me/proj/logs/%x-%j.out Power='

function factsOutput(scontrol: string, sacct: string, squeue = ''): string {
  return `${scontrol}\n@@aster-job-facts\nalice\n@@aster-job-facts\n${sacct}\n@@aster-squeue\n${squeue}\n`
}

function job(overrides: Partial<ResearchSlurmJobObservation> = {}): ResearchSlurmJobObservation {
  return {
    jobId: '4242',
    state: 'running',
    rawState: 'RUNNING',
    exitCode: 0,
    signal: 0,
    startedAt: '2026-12-01T00:00:00',
    endedAt: null,
    elapsed: '00:10:00',
    reason: null,
    source: 'sacct',
    ...overrides
  }
}

function observe(
  overrides: Partial<ResearchJobWatchObservation> = {}
): ResearchJobWatchObservation {
  return {
    now: at(1),
    job: job(),
    accounting: true,
    newLogLines: [],
    progressed: false,
    ...overrides
  }
}

const SEEN: ResearchWatchJobState = {
  state: 'running',
  rawState: 'RUNNING',
  reason: null,
  exitCode: null,
  signal: null,
  startedAt: null,
  endedAt: null,
  elapsed: null
}

function watchOn(...on: string[]) {
  return {
    conditions: parseResearchWatchConditions(on).map(formatResearchWatchCondition),
    fired: [],
    lastProgressAt: T0,
    jobState: SEEN
  }
}

describe('job watch ids and conditions', () => {
  it('takes a job or one array task, nothing vaguer', () => {
    expect(normalizeResearchWatchJobId(' 4242 ')).toBe('4242')
    expect(normalizeResearchWatchJobId('4242_7')).toBe('4242_7')
    expect(() => normalizeResearchWatchJobId('4242_[1-3]')).toThrow(/--job takes/)
    expect(() => normalizeResearchWatchJobId('abc')).toThrow(/--job takes/)
  })

  it('keeps metric conditions on Runs and started on jobs', () => {
    const job = parseResearchWatchConditions(['exit,started,stall:20', 'log:OOM'])
    expect(() => assertResearchWatchConditionsFit(job, 'job')).not.toThrow()
    expect(() => assertResearchWatchConditionsFit(job, 'run')).toThrow(/started is for --job/)
    expect(() =>
      assertResearchWatchConditionsFit(parseResearchWatchConditions(['metric:loss<1']), 'job')
    ).toThrow(/needs a Run's metrics/)
    expect(() =>
      assertResearchWatchConditionsFit(parseResearchWatchConditions(['nan']), 'job')
    ).toThrow(/needs a Run's metrics/)
  })
})

describe('reading SLURM for a job watch', () => {
  it('takes name, WorkDir and StdOut from scontrol and state from sacct', () => {
    const facts = parseResearchJobFactsOutput(
      '4242',
      factsOutput(SCONTROL, '4242|RUNNING|0:0|2026-12-01T00:00:00|Unknown|00:10:00')
    )
    expect(facts).toMatchObject({
      name: 'train lora',
      workDir: '/data/me/proj',
      stdoutPath: '/data/me/proj/logs/train lora-4242.out',
      accounting: true,
      job: { jobId: '4242', state: 'running', elapsed: '00:10:00', source: 'sacct' }
    })
  })

  it('falls back to scontrol state, resolves a relative StdOut and drops unknown patterns', () => {
    const relative = SCONTROL.replace('StdOut=/data/me/proj/logs/%x-%j.out', 'StdOut=slurm-%j.out')
    const facts = parseResearchJobFactsOutput(
      '4242',
      factsOutput(relative, 'sacct: error: Problem talking to the database')
    )
    expect(facts.stdoutPath).toBe('/data/me/proj/slurm-4242.out')
    expect(facts.accounting).toBe(false)
    expect(facts.job).toMatchObject({ state: 'running', source: 'squeue' })
    const odd = SCONTROL.replace('%x-%j.out', '%N-%j.out')
    expect(parseResearchJobFactsOutput('4242', factsOutput(odd, '')).stdoutPath).toBeNull()
  })

  it('expands array placeholders from the task', () => {
    expect(
      expandSlurmFilenamePattern('/o/%A_%a-%4j.log', {
        jobId: '4250',
        arrayJobId: '4242',
        arrayTaskId: '7',
        name: null,
        user: 'me'
      })
    ).toBe('/o/4242_7-4250.log')
  })

  it('folds an array into one job: going while a task is, else its worst end', () => {
    const going = parseResearchJobCheckOutput(
      '4242',
      '4242_1|COMPLETED|0:0|a|b|00:01:00\n4242_2|RUNNING|0:0|a|Unknown|00:02:00\n@@aster-squeue\n'
    )
    expect(going.job).toMatchObject({ jobId: '4242', state: 'running' })
    const ended = parseResearchJobCheckOutput(
      '4242',
      '4242_1|COMPLETED|0:0|a|b|00:01:00\n4242_2|FAILED|1:0|a|b|00:02:00\n@@aster-squeue\n'
    )
    expect(ended.job).toMatchObject({ state: 'failed', exitCode: 1 })
  })

  it('splits job state from the stdout chunk and its size', () => {
    const read = parseResearchJobCheckOutput(
      '4242',
      '4242|RUNNING|0:0|a|Unknown|00:03:00\n@@aster-squeue\n4242|RUNNING|None\n@@aster-job-log\n1200\nepoch 1\nepoch 2\npart'
    )
    expect(read).toMatchObject({ logSize: 1200, logText: 'epoch 1\nepoch 2\npart' })
    expect(read.job?.state).toBe('running')
    const withTail = parseResearchJobCheckOutput(
      '4242',
      '@@aster-squeue\n@@aster-job-log\n9000\nnew 1\nnew 2\n@@aster-job-tail\ncut line\nlast 1\nlast 2'
    )
    expect(withTail).toMatchObject({
      logText: 'new 1\nnew 2',
      tailText: 'cut line\nlast 1\nlast 2'
    })
    expect(researchJobTailLines(withTail.tailText, withTail.logSize)).toEqual(['last 1', 'last 2'])
    expect(researchJobTailLines('whole\nfile', 11)).toEqual(['whole', 'file'])
    const missing = parseResearchJobCheckOutput(
      '4242',
      '@@aster-squeue\n@@aster-job-log\nmissing\n'
    )
    expect(missing).toMatchObject({ job: null, logSize: null, logText: '' })
  })

  it('consumes whole lines and holds back a partial one', () => {
    expect(completeLogLines('a\nb\npart', false)).toEqual({ lines: ['a', 'b'], consumedBytes: 4 })
    expect(completeLogLines('no newline yet', false)).toEqual({ lines: [], consumedBytes: 0 })
    expect(completeLogLines('x'.repeat(10), true).consumedBytes).toBe(10)
  })
})

describe('evaluating a job watch', () => {
  it.each([
    ['exit', job({ state: 'completed', rawState: 'COMPLETED' }), ['exit']],
    ['succeeded', job({ state: 'completed', rawState: 'COMPLETED' }), ['succeeded']],
    ['failed', job({ state: 'out_of_memory', rawState: 'OUT_OF_MEMORY', exitCode: 0 }), ['failed']],
    ['failed', job({ state: 'completed', rawState: 'COMPLETED', exitCode: 2 }), ['failed']]
  ])('fires %s when the job ends that way', (condition, ended, expected) => {
    const result = evaluateResearchJobWatch(watchOn(condition), observe({ job: ended }))
    expect(result.firings.map((firing) => firing.condition)).toEqual(expected)
    expect(result.firings[0]).toMatchObject({ implicit: false })
    expect(result.ended).toBe(true)
  })

  it('still reports an end the agent did not ask for, once', () => {
    const result = evaluateResearchJobWatch(
      watchOn('failed'),
      observe({ job: job({ state: 'completed', rawState: 'COMPLETED' }) })
    )
    expect(result.firings).toEqual([expect.objectContaining({ condition: 'exit', implicit: true })])
  })

  it('fires started when the job leaves PENDING, and not before', () => {
    const queued = observe({ job: job({ state: 'pending', rawState: 'PENDING' }) })
    expect(evaluateResearchJobWatch(watchOn('started'), queued).firings).toEqual([])
    const running = evaluateResearchJobWatch(watchOn('started'), observe())
    expect(running.firings[0].evidence).toContain('running since')
    expect(running.ended).toBe(false)
  })

  it('counts stall only while running, from the last stdout growth', () => {
    const watch = watchOn('stall:30')
    expect(
      evaluateResearchJobWatch(watch, observe({ now: at(31), progressed: true })).firings
    ).toEqual([])
    const quiet = evaluateResearchJobWatch(watch, observe({ now: at(31) }))
    expect(quiet.firings[0].evidence).toBe('no new output for 31 min')
    const queued = evaluateResearchJobWatch(
      watch,
      observe({ now: at(31), job: job({ state: 'pending', rawState: 'PENDING' }) })
    )
    expect(queued.firings).toEqual([])
    expect(queued.lastProgressAt).toBe(at(31))
  })

  it('matches log patterns on new stdout lines only', () => {
    const result = evaluateResearchJobWatch(
      watchOn('log:CUDA out of memory'),
      observe({ newLogLines: ['step 10', 'RuntimeError: CUDA out of memory. Tried 2 GiB'] })
    )
    expect(result.firings[0].evidence).toContain('log line: RuntimeError: CUDA out of memory')
  })

  it('treats a job SLURM forgot after seeing it as ended, outcome unknown', () => {
    const result = evaluateResearchJobWatch(
      watchOn('succeeded'),
      observe({ job: null, accounting: false })
    )
    expect(result.ended).toBe(true)
    expect(result.firings).toEqual([expect.objectContaining({ condition: 'exit', implicit: true })])
    expect(result.firings[0].evidence).toContain('keeps no accounting')
    const neverSeen = evaluateResearchJobWatch(
      { ...watchOn('exit'), jobState: null },
      observe({ job: null })
    )
    expect(neverSeen.ended).toBe(false)
  })

  it('describes the end in SLURM words with exit and elapsed', () => {
    expect(
      describeResearchJobState({
        ...SEEN,
        state: 'timeout',
        rawState: 'TIMEOUT',
        exitCode: 0,
        signal: 15,
        elapsed: '1-00:00:12',
        reason: 'hit its time limit'
      })
    ).toBe('TIMEOUT, exit 0 (signal 15), elapsed 1-00:00:12, hit its time limit')
  })
})
