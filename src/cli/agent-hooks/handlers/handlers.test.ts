import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capturedInput,
  capturedReadResult,
  createHookHarness,
  type HookHarness
} from '../agent-hook-harness.test-fixture'
import { readRecord } from '../hook-types'
import { LOOP_REPEAT_LIMIT } from './loop-guard'

let harness: HookHarness

beforeEach(() => {
  harness = createHookHarness()
})

afterEach(() => {
  harness.dispose()
})

function hookOutput(stdout: string): Record<string, unknown> {
  return readRecord(readRecord(JSON.parse(stdout))?.hookSpecificOutput) ?? {}
}

async function hookSpecific(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  return hookOutput((await harness.run(input)).stdout)
}

function bash(event: 'PreToolUse' | 'PostToolUse', command: string, id: string, response?: object) {
  return capturedInput(event, 'Bash', {
    tool_use_id: id,
    tool_input: { command, description: 'x' },
    ...(response ? { tool_response: response } : {})
  })
}

const SMALL = '/work/project/small.txt'

describe('output trimming', () => {
  it('cuts a long Bash result to head, tail and error lines and saves the whole output', async () => {
    const stdout = Array.from({ length: 400 }, (_, i) =>
      i === 200 ? 'RuntimeError: CUDA out of memory' : `step ${i} loss 0.${i}`
    ).join('\n')
    const response = {
      stdout,
      stderr: '',
      interrupted: false,
      isImage: false,
      noOutputExpected: false
    }
    const out = await hookSpecific(bash('PostToolUse', 'python eval.py', 'toolu_trim', response))
    const updated = readRecord(out.updatedToolOutput) ?? {}
    // Same shape as the tool's own output, or Claude discards the rewrite.
    expect(Object.keys(updated).sort()).toEqual(Object.keys(response).sort())
    const text = String(updated.stdout)
    expect(text.length).toBeLessThan(4096)
    expect(text).toContain('step 0 loss')
    expect(text).toContain('step 399 loss')
    expect(text).toContain('201: RuntimeError: CUDA out of memory')
    const saved = [...harness.written.keys()].find((path) => path.endsWith('toolu_trim.txt'))
    expect(saved).toBeDefined()
    expect(text).toContain(`full output saved to ${saved}`)
    expect(harness.written.get(saved ?? '')).toContain('step 250 loss')
  })

  it('leaves short output, skill guides and the full-output escape alone', async () => {
    const big = { stdout: 'x\n'.repeat(5000), stderr: '', interrupted: false, isImage: false }
    expect((await harness.run(capturedInput('PostToolUse', 'Bash'))).stdout).toBe('{}\n')
    expect(
      (await harness.run(bash('PostToolUse', 'aster skills get aster-core', 'a', big))).stdout
    ).toBe('{}\n')
    expect(
      (await harness.run(bash('PostToolUse', 'cat big # aster: full-output', 'b', big))).stdout
    ).toBe('{}\n')
  })

  it('trims a whole-file Read of a training log, labelling the real line numbers', async () => {
    const read = capturedReadResult('train.log')
    const response = readRecord(read.tool_response)
    expect(String(readRecord(response?.file)?.content).length).toBeGreaterThan(4096)
    const updated = readRecord((await hookSpecific(read)).updatedToolOutput)
    const file = readRecord(updated?.file) ?? {}
    expect(updated?.type).toBe('text')
    expect(file.filePath).toBe('/work/project/train.log')
    expect(file.totalLines).toBe(readRecord(response?.file)?.totalLines)
    expect(String(file.content)).toContain('[file lines 1-')
    expect(String(file.content)).toContain('RuntimeError: CUDA out of memory')
    expect(String(file.content).length).toBeLessThan(4500)
  })

  it('keeps a Read the agent narrowed itself, and source files', async () => {
    const narrowed = {
      ...capturedReadResult('train.log'),
      tool_input: { file_path: '/work/project/train.log', offset: 1, limit: 400 }
    }
    expect((await harness.run(narrowed)).stdout).toBe('{}\n')
    const source = {
      ...capturedReadResult('train.log'),
      tool_input: { file_path: '/work/project/model.py' }
    }
    expect((await harness.run(source)).stdout).toBe('{}\n')
  })
})

describe('re-read guard', () => {
  beforeEach(() => {
    harness.files.set(SMALL, { mtimeMs: 1000, size: 29 })
  })

  it('answers a cat of a file already Read with a short note instead of its text, without denying', async () => {
    await harness.run(capturedInput('PostToolUse', 'Read'))
    const pre = await harness.run(bash('PreToolUse', 'cat small.txt', 'toolu_cat'))
    // No permission decision: the call runs, so nothing is blocked.
    expect(pre.stdout).toBe('{}\n')
    const response = {
      stdout: 'hello small file\nsecond line',
      stderr: '',
      interrupted: false,
      isImage: false,
      noOutputExpected: false
    }
    const updated = readRecord(
      (await hookSpecific(bash('PostToolUse', 'cat small.txt', 'toolu_cat', response)))
        .updatedToolOutput
    )
    expect(updated).toMatchObject({
      interrupted: false,
      isImage: false,
      noOutputExpected: false,
      stderr: ''
    })
    expect(String(updated?.stdout)).toMatch(
      /^Aster: \/work\/project\/small\.txt has not changed since you read it at \d\d:\d\d:\d\d/
    )
  })

  it('lets the next identical read through, so the agent can still get the text', async () => {
    await harness.run(capturedInput('PostToolUse', 'Read'))
    const response = { stdout: 'hello', stderr: '', interrupted: false, isImage: false }
    await harness.run(bash('PreToolUse', 'cat small.txt', 'one'))
    expect(
      (await hookSpecific(bash('PostToolUse', 'cat small.txt', 'one', response))).updatedToolOutput
    ).toBeDefined()
    await harness.run(bash('PreToolUse', 'cat small.txt', 'two'))
    expect((await harness.run(bash('PostToolUse', 'cat small.txt', 'two', response))).stdout).toBe(
      '{}\n'
    )
  })

  it('leaves whole-file Read repeats to Claude, and reads a changed file normally', async () => {
    await harness.run(capturedInput('PostToolUse', 'Read'))
    await harness.run(capturedInput('PreToolUse', 'Read', { tool_use_id: 'again' }))
    expect(
      (await harness.run(capturedInput('PostToolUse', 'Read', { tool_use_id: 'again' }))).stdout
    ).toBe('{}\n')
    harness.files.set(SMALL, { mtimeMs: 2000, size: 30 })
    await harness.run(bash('PreToolUse', 'cat small.txt', 'changed'))
    const response = { stdout: 'new', stderr: '', interrupted: false, isImage: false }
    expect(
      (await harness.run(bash('PostToolUse', 'cat small.txt', 'changed', response))).stdout
    ).toBe('{}\n')
  })

  it('forgets every read on compaction', async () => {
    await harness.run(capturedInput('PostToolUse', 'Read'))
    await harness.run(capturedInput('SessionStart', undefined, { source: 'compact' }))
    await harness.run(bash('PreToolUse', 'cat small.txt', 'after'))
    const response = { stdout: 'hello', stderr: '', interrupted: false, isImage: false }
    expect(
      (await harness.run(bash('PostToolUse', 'cat small.txt', 'after', response))).stdout
    ).toBe('{}\n')
  })

  it('forgets a file the agent edits', async () => {
    await harness.run(capturedInput('PostToolUse', 'Read'))
    await harness.run(capturedInput('PostToolUse', 'Edit'))
    await harness.run(bash('PreToolUse', 'head -n 5 small.txt', 'h'))
    const response = { stdout: 'hello', stderr: '', interrupted: false, isImage: false }
    expect(
      (await harness.run(bash('PostToolUse', 'head -n 5 small.txt', 'h', response))).stdout
    ).toBe('{}\n')
  })

  it('keeps subagent reads apart from the main agent', async () => {
    await harness.run(capturedInput('PostToolUse', 'Read', { agent_id: 'sub-1' }))
    await harness.run(bash('PreToolUse', 'cat small.txt', 'main'))
    const response = { stdout: 'hello', stderr: '', interrupted: false, isImage: false }
    expect((await harness.run(bash('PostToolUse', 'cat small.txt', 'main', response))).stdout).toBe(
      '{}\n'
    )
  })
})

describe('loop guard', () => {
  it('redirects once on the third identical failure, then notifies Aster once', async () => {
    const failure = capturedInput('PostToolUseFailure', 'Bash')
    const outputs: Record<string, unknown>[] = []
    for (let attempt = 0; attempt < LOOP_REPEAT_LIMIT + 2; attempt++) {
      harness.clock.now += 1000
      outputs.push(
        await hookSpecific({
          ...failure,
          tool_input: { command: 'ls  /nonexistent-dir-xyz', description: `try ${attempt}` }
        })
      )
    }
    expect(outputs[0].additionalContext).toBeUndefined()
    expect(outputs[1].additionalContext).toBeUndefined()
    expect(String(outputs[2].additionalContext)).toContain('has now failed 3 times')
    expect(String(outputs[2].additionalContext)).toContain(
      'ls: /nonexistent-dir-xyz: No such file or directory'
    )
    expect(String(outputs[3].additionalContext)).toContain('Aster has told the user')
    expect(outputs[4].additionalContext).toBeUndefined()
    expect(harness.notices).toHaveLength(1)
    expect(harness.notices[0]).toMatchObject({ kind: 'loop-guard' })
  })

  it('starts over after the same call succeeds, and ignores interrupts', async () => {
    const failure = capturedInput('PostToolUseFailure', 'Bash')
    await harness.run(failure)
    await harness.run(failure)
    await harness.run(
      bash('PostToolUse', 'ls /nonexistent-dir-xyz', 'ok', {
        stdout: '',
        stderr: '',
        interrupted: false,
        isImage: false
      })
    )
    expect((await hookSpecific(failure)).additionalContext).toBeUndefined()
    await harness.run({ ...failure, is_interrupt: true })
    expect((await hookSpecific(failure)).additionalContext).toBeUndefined()
  })
})

describe('agent rules', () => {
  it('denies with the fix as the reason', async () => {
    const out = await hookSpecific(bash('PreToolUse', 'python train.py --epochs 3', 'd'))
    expect(out.permissionDecision).toBe('deny')
    expect(String(out.permissionDecisionReason)).toContain('Aster rule train-outside-run-exec')
    expect(String(out.permissionDecisionReason)).toContain('Fix: aster research run exec')
    const wrapped = await harness.run(
      bash('PreToolUse', 'aster research run exec --experiment e -- python train.py', 'w')
    )
    expect(hookOutput(wrapped.stdout).permissionDecision).toBeUndefined()
  })

  it('warns in context and lets the call run', async () => {
    const edit = capturedInput('PreToolUse', 'Edit', {
      tool_input: {
        file_path: '/work/project/paper/results.tex',
        old_string: 'TBD',
        new_string: 'accuracy 91.4'
      }
    })
    const out = await hookSpecific(edit)
    expect(out.permissionDecision).toBeUndefined()
    expect(String(out.additionalContext)).toContain('Aster rule number-without-claim (warning)')
  })

  it('only logs shadow rules, and denies writes into sealed folders', async () => {
    expect((await harness.run(bash('PreToolUse', 'rm -rf build', 's'))).stdout).toBe('{}\n')
    const shadow = [...harness.written.entries()].find(([path]) =>
      path.endsWith('rules-shadow.jsonl')
    )
    expect(shadow?.[1]).toContain('"rule":"shadow-rm"')
    const sealed = capturedInput('PreToolUse', 'Edit', {
      tool_input: {
        file_path: '/work/project/eval/sealed/test.json',
        old_string: 'a',
        new_string: 'b'
      }
    })
    expect((await hookSpecific(sealed)).permissionDecision).toBe('deny')
  })
})

describe('compaction', () => {
  it('injects the state brief on compact and resume', async () => {
    harness.asterResult = () => ({
      code: 0,
      stdout: '# Research state\n- Run lora-r16/seed-42: running\n'
    })
    const out = await hookSpecific(capturedInput('SessionStart', undefined, { source: 'compact' }))
    expect(String(out.additionalContext)).toContain('was just summarized')
    expect(String(out.additionalContext)).toContain('Run lora-r16/seed-42: running')
    expect(harness.asterCalls[0]).toEqual([
      'research',
      'state',
      'brief',
      '--max-chars',
      '9000',
      '--session',
      '11111111-1111-4111-8111-111111111111'
    ])
    expect(
      String(
        (await hookSpecific(capturedInput('SessionStart', undefined, { source: 'resume' })))
          .additionalContext
      )
    ).toContain('was resumed')
    expect(
      (await harness.run(capturedInput('SessionStart', undefined, { source: 'startup' }))).stdout
    ).toBe('{}\n')
  })

  it('injects nothing while the brief command does not exist yet', async () => {
    harness.asterResult = () => ({ code: 1, stdout: 'Unknown command: research state brief' })
    expect(
      (await harness.run(capturedInput('SessionStart', undefined, { source: 'compact' }))).stdout
    ).toBe('{}\n')
  })

  it('writes PreCompact instructions with the last request, brief path and IDs', async () => {
    harness.asterResult = () => ({
      code: 0,
      stdout: JSON.stringify({
        path: '/work/project/.aster/local/state/brief.md',
        json: {
          runs: [{ id: 'lora-r16/seed-42', state: 'running' }],
          claims: [{ claimId: 'c-7', value: 0.914 }]
        }
      })
    })
    await harness.run(
      capturedInput('UserPromptSubmit', undefined, {
        prompt: 'Compare seed-42 against the r8 baseline'
      })
    )
    const result = await harness.run(capturedInput('PreCompact'))
    expect(result.stdout).not.toContain('{}')
    expect(result.stdout).toContain('Compare seed-42 against the r8 baseline')
    expect(result.stdout).toContain('/work/project/.aster/local/state/brief.md')
    expect(result.stdout).toContain('IDs in the current state: lora-r16/seed-42, c-7')
    expect(result.stdout).toContain('Drop: command and training logs, file bodies')
    expect(result.stdout.length).toBeLessThanOrEqual(10_001)
  })

  it('falls back to the transcript for the last request and still answers without a brief', async () => {
    harness.services.readTail = () =>
      [
        '{"type":"user","message":{"role":"user","content":"Plot the ablation"}}',
        '{"type":"assistant","message":{"role":"assistant","content":[]}}',
        '{"type":"user","message":{"role":"user","content":[{"type":"tool_result","content":"x"}]}}'
      ].join('\n')
    const result = await harness.run(capturedInput('PreCompact'))
    expect(result.stdout).toContain('Plot the ablation')
    expect(result.stdout).toContain('`aster research state brief`')
  })
})
