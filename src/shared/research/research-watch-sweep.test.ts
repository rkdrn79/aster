import { describe, expect, it } from 'vitest'
import {
  researchJobWatchSchema,
  type ResearchJobWatch,
  type ResearchWatchSweep
} from './research-run-watch'
import {
  evaluateResearchSweep,
  parseResearchSweepConditions,
  planResearchWatch,
  researchSweepMemberState,
  splitResearchWatchTargets
} from './research-watch-sweep'

const AT = '2026-12-14T10:00:00.000Z'

function member(
  jobId: string,
  state: 'running' | 'completed' | 'failed' | 'cancelled-watch',
  sweep?: ResearchWatchSweep
): ResearchJobWatch {
  const ended = state === 'completed' || state === 'failed'
  return researchJobWatchSchema.parse({
    kind: 'job',
    id: `w-member${jobId}`,
    createdAt: AT,
    conditions: ['exit'],
    notify: 'self',
    message: null,
    owner: null,
    state: ended ? 'done' : state === 'running' ? 'active' : 'cancelled',
    endedAt: ended ? AT : null,
    ...(sweep ? { sweep } : {}),
    logCursor: { offset: 0, size: null, mtimeMs: null },
    lastProgressAt: AT,
    lastCheckedAt: null,
    lastError: null,
    fired: [],
    job: { targetId: null, hostLabel: null, jobId, name: null, stdoutPath: null, workDir: null },
    jobState: {
      state: state === 'failed' ? 'failed' : ended ? 'completed' : 'running',
      rawState: state === 'failed' ? 'FAILED' : ended ? 'COMPLETED' : 'RUNNING',
      reason: null,
      exitCode: state === 'failed' ? 1 : ended ? 0 : null,
      signal: null,
      startedAt: null,
      endedAt: null,
      elapsed: null
    },
    logTail: []
  })
}

describe('research watch sweep targets', () => {
  it('splits comma lists, dropping blanks and repeats', () => {
    expect(splitResearchWatchTargets('1, 2,,2,3')).toEqual(['1', '2', '3'])
    expect(splitResearchWatchTargets('a/b')).toEqual(['a/b'])
  })

  it('reads sweep words from --on, and nothing else beside them', () => {
    expect(parseResearchSweepConditions(['failed,stall:30'])).toBeNull()
    expect(parseResearchSweepConditions(['all-exit'])).toEqual(['all-exit'])
    expect(parseResearchSweepConditions(['any-failed,ALL-EXIT', 'any-failed'])).toEqual([
      'any-failed',
      'all-exit'
    ])
    expect(() => parseResearchSweepConditions(['all-exit,failed'])).toThrow(
      'A sweep takes only all-exit, any-exit, any-failed; remove failed'
    )
  })

  it('plans several targets as a sweep and one target as a plain watch', () => {
    expect(planResearchWatch({ targets: '1,2,3', on: ['all-exit'] })).toEqual({
      kind: 'sweep',
      targets: ['1', '2', '3'],
      until: ['all-exit']
    })
    expect(planResearchWatch({ targets: '1', on: ['any-exit'] })).toEqual({
      kind: 'single',
      target: '1',
      on: ['exit']
    })
    expect(planResearchWatch({ targets: '1', on: ['any-failed'] })).toMatchObject({
      on: ['failed']
    })
    expect(planResearchWatch({ targets: '1', on: ['failed', 'stall:30'] })).toEqual({
      kind: 'single',
      target: '1',
      on: ['failed', 'stall:30']
    })
    expect(() => planResearchWatch({ targets: '1,2', on: ['exit'] })).toThrow(
      '2 targets need --on all-exit'
    )
    const many = Array.from({ length: 101 }, (_, index) => String(index + 1)).join(',')
    expect(() => planResearchWatch({ targets: many, on: ['all-exit'] })).toThrow('at most 100')
  })
})

describe('research sweep evaluation', () => {
  it('classifies a member by how it ended', () => {
    expect(researchSweepMemberState(member('1', 'running'))).toEqual({ phase: 'running' })
    expect(researchSweepMemberState(member('1', 'completed'))).toEqual({
      phase: 'ended',
      outcome: 'succeeded'
    })
    expect(researchSweepMemberState(member('1', 'failed'))).toEqual({
      phase: 'ended',
      outcome: 'failed'
    })
    expect(researchSweepMemberState(member('1', 'cancelled-watch'))).toEqual({ phase: 'cancelled' })
  })

  it('all-exit holds when every member not cancelled has ended', () => {
    const members = [member('1', 'completed'), member('2', 'running'), member('3', 'running')]
    expect(evaluateResearchSweep(members, ['all-exit']).because).toBeNull()
    const done = [member('1', 'completed'), member('2', 'failed'), member('3', 'cancelled-watch')]
    expect(evaluateResearchSweep(done, ['all-exit']).because).toBe('all-exit')
    // Every member cancelled: nothing ended, nothing to wake for.
    const none = [member('1', 'cancelled-watch'), member('2', 'cancelled-watch')]
    expect(evaluateResearchSweep(none, ['all-exit']).because).toBeNull()
  })

  it('any-exit holds at the first end, any-failed only at a bad one', () => {
    const clean = [member('1', 'completed'), member('2', 'running')]
    expect(evaluateResearchSweep(clean, ['any-exit']).because).toBe('any-exit')
    expect(evaluateResearchSweep(clean, ['any-failed']).because).toBeNull()
    const bad = [member('1', 'completed'), member('2', 'failed'), member('3', 'running')]
    expect(evaluateResearchSweep(bad, ['any-failed']).because).toBe('any-failed')
    // The first word of the sweep that holds is the reason.
    expect(evaluateResearchSweep(bad, ['all-exit', 'any-failed']).because).toBe('any-failed')
    expect(evaluateResearchSweep(bad, ['any-failed']).running).toHaveLength(1)
  })
})
