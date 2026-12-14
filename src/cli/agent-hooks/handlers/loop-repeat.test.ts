import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from '../agent-hook-harness.test-fixture'
import { readRecord, type RepeatState } from '../hook-types'
import { NOTICE_AT, PERSON_NOTICE_AT, STEER_AT } from './guardrail-text'
import { observeRepeat, type CallFacts } from './loop-repeat'

describe('observeRepeat', () => {
  const call = (sig: string, result = 'r', extra: Partial<CallFacts> = {}): CallFacts => ({
    sig,
    result,
    poller: false,
    failed: false,
    ...extra
  })
  const run = (calls: CallFacts[]) => {
    const state: RepeatState = { history: [] }
    return calls.map((entry) => observeRepeat(state, entry))
  }

  it('notes the 3rd, 5th and 8th identical call with the same result, and nothing between', () => {
    const findings = run(Array.from({ length: 9 }, () => call('a')))
    expect(findings.map((finding) => finding?.kind ?? null)).toEqual([
      null,
      null,
      'streak',
      null,
      'streak',
      null,
      null,
      'streak',
      null
    ])
    expect(findings[NOTICE_AT - 1]).toMatchObject({ count: 3, steer: false, person: false })
    expect(findings[STEER_AT - 1]).toMatchObject({ count: 5, steer: true, person: false })
    expect(findings[PERSON_NOTICE_AT - 1]).toMatchObject({ count: 8, steer: true, person: true })
  })

  it('starts over when the result changes, and ignores a call that failed', () => {
    const calls = [call('a'), call('a'), call('a', 'other'), call('a'), call('a')]
    expect(run(calls).every((finding) => finding === undefined)).toBe(true)
    const failing = run(Array.from({ length: 4 }, () => call('a', 'err', { failed: true })))
    expect(failing.every((finding) => finding === undefined)).toBe(true)
  })

  it('finds an A-B-A-B cycle at the third lap and steers at the fifth', () => {
    const calls = Array.from({ length: 10 }, (_, index) => call(index % 2 === 0 ? 'a' : 'b'))
    const findings = run(calls)
    // Six calls are three laps of a pair.
    expect(findings.slice(0, 5).every((finding) => finding === undefined)).toBe(true)
    expect(findings[5]).toMatchObject({ kind: 'cycle', period: 2, count: 3, steer: false })
    // The seventh call holds the same three laps again: noted once, not twice.
    expect(findings[6]).toBeUndefined()
    expect(findings[7]).toBeUndefined()
    expect(findings[9]).toMatchObject({ kind: 'cycle', period: 2, count: 5, steer: true })
  })

  it('finds cycles of three and four calls, and needs the same results in every lap', () => {
    const three = run(Array.from({ length: 9 }, (_, index) => call(['a', 'b', 'c'][index % 3])))
    expect(three[8]).toMatchObject({ kind: 'cycle', period: 3, count: 3 })
    const four = run(
      Array.from({ length: 12 }, (_, index) => call(['a', 'b', 'c', 'd'][index % 4]))
    )
    expect(four[11]).toMatchObject({ kind: 'cycle', period: 4, count: 3 })
    // Progress: call a returns something new each lap, so nothing repeats.
    const moving = Array.from({ length: 12 }, (_, index) =>
      call(index % 2 === 0 ? 'a' : 'b', index % 2 === 0 ? `r${index}` : 'same')
    )
    expect(run(moving).every((finding) => finding === undefined)).toBe(true)
  })

  it('leaves pollers alone, in a streak and in a cycle of pollers only', () => {
    const polls = run(Array.from({ length: 8 }, () => call('squeue', 'R', { poller: true })))
    expect(polls.every((finding) => finding === undefined)).toBe(true)
    const pair = run(
      Array.from({ length: 8 }, (_, index) =>
        call(index % 2 === 0 ? 'squeue' : 'sacct', 'R', { poller: true })
      )
    )
    expect(pair.every((finding) => finding === undefined)).toBe(true)
    const mixed = run(
      Array.from({ length: 6 }, (_, index) =>
        index % 2 === 0 ? call('squeue', 'R', { poller: true }) : call('ls', 'x')
      )
    )
    expect(mixed[5]).toMatchObject({ kind: 'cycle', period: 2 })
  })

  it('notes a side-effecting call that keeps succeeding, even when only its identifiers change', () => {
    const findings = run(
      [1, 2, 3, 4, 5].map((index) => call('write', `r${index}`, { replay: 'same-without-ids' }))
    )
    expect(findings.map((finding) => finding?.kind ?? null)).toEqual([
      null,
      null,
      'success',
      null,
      'success'
    ])
    expect(findings[4]).toMatchObject({ steer: true })
    // A call that changed the outcome in between is not a replay.
    const changed = run(
      ['x', 'x', 'y', 'x', 'x'].map((replay, index) => call('write', `r${index}`, { replay }))
    )
    expect(changed.every((finding) => finding === undefined)).toBe(true)
  })
})

describe('loop guard handler: repeated successes', () => {
  let harness: HookHarness
  beforeEach(() => {
    harness = createHookHarness()
    harness.services.routing = () => []
    harness.services.rules = () => []
  })
  afterEach(() => harness.dispose())

  const done = (command: string, stdout = 'same output') =>
    capturedInput('PostToolUse', 'Bash', {
      tool_input: { command },
      tool_response: { stdout, stderr: '', interrupted: false, isImage: false }
    })

  async function context(input: Record<string, unknown>): Promise<string | undefined> {
    const out = readRecord(
      readRecord(JSON.parse((await harness.run(input)).stdout))?.hookSpecificOutput
    )
    return typeof out?.additionalContext === 'string' ? out.additionalContext : undefined
  }

  it('adds the Hermes notice at the third identical result, the steer at the fifth, and tells the person at the eighth', async () => {
    const seen: (string | undefined)[] = []
    for (let attempt = 0; attempt < 9; attempt++) {
      seen.push(await context(done('git status --short')))
    }
    expect(seen[1]).toBeUndefined()
    expect(seen[2]).toContain('3rd consecutive identical call to Bash')
    expect(seen[2]).toContain('Do not repeat it')
    expect(seen[3]).toBeUndefined()
    expect(seen[4]).toContain('you have now made it 5 times in a row')
    expect(seen[4]).toContain('Repeating it will not change the outcome')
    expect(seen[7]).toContain('8 times in a row')
    expect(seen[8]).toBeUndefined()
    expect(harness.notices).toHaveLength(1)
    expect(harness.notices[0]).toMatchObject({
      kind: 'loop-repeat',
      title: 'An agent keeps repeating the same step'
    })
  })

  it('catches two commands that alternate with the same results, and says it is a cycle', async () => {
    const seen: (string | undefined)[] = []
    for (let attempt = 0; attempt < 6; attempt++) {
      seen.push(
        await context(
          attempt % 2 === 0 ? done('cat results.json', 'a') : done('python check.py', 'b')
        )
      )
    }
    expect(seen.slice(0, 5).every((text) => text === undefined)).toBe(true)
    expect(seen[5]).toContain('the same cycle of 2 tool calls (ending with Bash)')
  })

  it('does not call a status poll a loop, and the person speaking starts a clean history', async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      // The auto-watch nudge may speak at the second poll; the loop guard must not.
      expect((await context(done('squeue -j 77 -h -o %T', 'RUNNING'))) ?? '').not.toContain(
        'Aster loop guard'
      )
    }
    await context(done('ls'))
    await context(done('ls'))
    await harness.run(capturedInput('UserPromptSubmit'))
    expect(await context(done('ls'))).toBeUndefined()
  })

  it('notes a repeated identical write that keeps succeeding', async () => {
    const write = (id: string) =>
      capturedInput('PostToolUse', 'Edit', {
        tool_name: 'Write',
        tool_input: { file_path: '/work/project/notes.md', content: 'hello' },
        tool_response: { type: 'create', filePath: '/work/project/notes.md', request_id: id }
      })
    const seen: (string | undefined)[] = []
    for (const id of ['a', 'b', 'c']) {
      seen.push(await context(write(id)))
    }
    expect(seen[2]).toContain('3rd consecutive call to Write with identical arguments')
    expect(seen[2]).toContain('each one succeeded')
  })

  it('keeps the third-failure redirect and the fourth-failure notice as they were', async () => {
    const failure = capturedInput('PostToolUseFailure', 'Bash', {
      tool_input: { command: 'ls /nonexistent-dir-xyz' }
    })
    const seen: (string | undefined)[] = []
    for (let attempt = 0; attempt < 5; attempt++) {
      seen.push(await context(failure))
    }
    expect(seen[2]).toContain('has now failed 3 times')
    expect(seen[2]).not.toContain('consecutive identical call')
    expect(seen[3]).toContain('Aster has told the user')
    expect(harness.notices.map((notice) => notice.kind)).toEqual(['loop-guard'])
  })
})
