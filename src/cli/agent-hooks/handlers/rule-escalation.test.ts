import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from '../agent-hook-harness.test-fixture'
import { readRecord } from '../hook-types'

let harness: HookHarness

beforeEach(() => {
  harness = createHookHarness()
  harness.services.routing = () => []
})

afterEach(() => harness.dispose())

const pre = (command: string, extra: Record<string, unknown> = {}) =>
  capturedInput('PreToolUse', 'Bash', { tool_input: { command }, ...extra })

async function denial(command: string, extra: Record<string, unknown> = {}) {
  harness.clock.now += 1000
  const { stdout } = await harness.run(pre(command, extra))
  const out = readRecord(readRecord(JSON.parse(stdout))?.hookSpecificOutput) ?? {}
  return { decision: out.permissionDecision, reason: String(out.permissionDecisionReason ?? '') }
}

describe('deny escalation', () => {
  it('repeats the rule text twice, then stops it, steers the agent and tells the person once', async () => {
    const first = await denial('python train.py --epochs 3')
    const second = await denial('python train.py --epochs 3')
    for (const { decision, reason } of [first, second]) {
      expect(decision).toBe('deny')
      expect(reason).toContain('Aster rule train-outside-run-exec')
      expect(reason).toContain('Fix: aster research run exec')
    }
    expect(harness.notices).toHaveLength(0)

    const third = await denial('python train.py --epochs 3')
    expect(third.decision).toBe('deny')
    expect(third.reason).toContain('attempt 3 of the exact same Bash call')
    expect(third.reason).toContain('Aster rule train-outside-run-exec refused it every time')
    expect(third.reason).toContain('tell the person which rule blocks this step')
    expect(third.reason).not.toContain('Fix:')
    expect(third.reason).not.toContain('Training must run through the harness')
    expect(harness.notices).toHaveLength(1)
    expect(harness.notices[0]).toMatchObject({
      kind: 'rule-escalation',
      title: 'An agent keeps hitting a blocked step'
    })
    expect(harness.notices[0].body).toContain('Rule train-outside-run-exec refused')
    expect(harness.notices[0].body).toContain('python train.py --epochs 3')

    // A fourth try is still refused with the short steer, and does not notify again.
    const fourth = await denial('python train.py --epochs 3')
    expect(fourth.reason).toContain('attempt 4')
    expect(fourth.reason).not.toContain('Fix:')
    expect(harness.notices).toHaveLength(1)
  })

  it('counts a call by what it is, not by its spacing, and a different call on its own', async () => {
    await denial('python train.py   --epochs 3')
    await denial('python train.py --epochs 3')
    expect((await denial('python  train.py --epochs 3')).reason).toContain('attempt 3')
    const other = await denial('python train.py --epochs 4')
    expect(other.reason).toContain('Fix: aster research run exec')
    expect(other.reason).not.toContain('attempt')
  })

  it('counts per session, and starts over when the denials are far apart', async () => {
    await denial('python train.py')
    await denial('python train.py')
    const elsewhere = await denial('python train.py', { session_id: 'another-session' })
    expect(elsewhere.reason).toContain('Fix:')
    harness.clock.now += 31 * 60 * 1000
    expect((await denial('python train.py')).reason).toContain('Fix:')
  })

  it('counts a write into a sealed folder the same way', async () => {
    const edit = capturedInput('PreToolUse', 'Edit', {
      tool_input: {
        file_path: '/work/project/eval/sealed/test.json',
        old_string: 'a',
        new_string: 'b'
      }
    })
    const reasons: string[] = []
    for (let attempt = 0; attempt < 3; attempt++) {
      const { stdout } = await harness.run(edit)
      reasons.push(
        String(
          readRecord(readRecord(JSON.parse(stdout))?.hookSpecificOutput)?.permissionDecisionReason
        )
      )
    }
    expect(reasons[1]).toContain('Fix: Write results under the Run folder')
    expect(reasons[2]).toContain('attempt 3 of the exact same Edit call')
    expect(harness.notices[0].body).toContain('sealed-eval')
  })

  it('never escalates a warning, which does not refuse anything', async () => {
    const edit = capturedInput('PreToolUse', 'Edit', {
      tool_input: {
        file_path: '/work/project/paper/results.tex',
        old_string: 'TBD',
        new_string: 'accuracy 91.4'
      }
    })
    for (let attempt = 0; attempt < 5; attempt++) {
      const out = readRecord(
        readRecord(JSON.parse((await harness.run(edit)).stdout))?.hookSpecificOutput
      )
      expect(out?.permissionDecision).toBeUndefined()
      expect(String(out?.additionalContext)).toContain('(warning)')
    }
    expect(harness.notices).toHaveLength(0)
  })
})
