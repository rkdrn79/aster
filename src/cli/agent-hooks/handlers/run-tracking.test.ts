import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from '../agent-hook-harness.test-fixture'
import { parseAgentRules } from '../hook-data'
import { readRecord } from '../hook-types'
import { countRegisteredRuns, unregisteredLaunches } from './run-tracking'

type Step = Record<string, string>
const SESSIONS: { name: string; steps: Step[] }[] = JSON.parse(
  readFileSync(join(__dirname, '..', '__fixtures__', 'stop-rule-sessions.json'), 'utf8')
).sessions

// The Stop rule runs on the rules the app ships, so a change to the launch patterns or to the
// rule text reaches these tests.
const RULES = parseAgentRules(
  JSON.parse(
    readFileSync(join(__dirname, '..', '..', '..', '..', 'resources', 'agent-rules.json'), 'utf8')
  )
)

let harness: HookHarness

beforeEach(() => {
  harness = createHookHarness()
  harness.services.rules = () => RULES
  harness.services.routing = () => []
})

afterEach(() => harness.dispose())

const RESPONSE = { stdout: 'ok', stderr: '', interrupted: false, isImage: false }

const pre = (command: string) =>
  capturedInput('PreToolUse', 'Bash', { tool_input: { command }, tool_use_id: command })
const post = (command: string, response: Record<string, unknown> = RESPONSE) =>
  capturedInput('PostToolUse', 'Bash', {
    tool_input: { command },
    tool_use_id: command,
    tool_response: response
  })
const stop = (extra: Record<string, unknown> = {}) => capturedInput('Stop', undefined, extra)

async function stopOutput(extra: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  return JSON.parse((await harness.run(stop(extra))).stdout)
}

describe('stop-with-unregistered-run', () => {
  it('blocks Stop once, with the launch and the fix, when a launch has no Run', async () => {
    await harness.run(post('nohup python train.py --lr 3e-4 > out.log 2>&1 &'))
    const blocked = await stopOutput()
    expect(blocked.decision).toBe('block')
    const reason = String(blocked.reason)
    expect(reason).toContain('Aster rule stop-with-unregistered-run')
    expect(reason).toContain('Launched without a Run (1): `nohup python train.py --lr 3e-4')
    expect(reason).toContain('new-run --experiment')
    expect(reason).toContain('run finish')
    expect(readRecord(blocked.hookSpecificOutput)).toBeUndefined()
  })

  it('never blocks twice in a row: Stop while Claude is already continuing is left alone', async () => {
    await harness.run(post('python eval.py --split val'))
    const active = await harness.run(stop({ stop_hook_active: true }))
    expect(active).toMatchObject({ stdout: '{}\n', ran: [] })
    expect((await stopOutput()).decision).toBe('block')
    // Claude continues for the block and stops again: stop_hook_active is true, so the hook is skipped.
    expect((await harness.run(stop({ stop_hook_active: true }))).stdout).toBe('{}\n')
  })

  it('reports a set of launches once, and again only when a new one is added', async () => {
    await harness.run(post('python train.py --seed 1'))
    expect((await stopOutput()).decision).toBe('block')
    // The next turn ends with the same launch still unregistered: no second nag.
    expect((await harness.run(stop())).stdout).toBe('{}\n')
    await harness.run(post('python train.py --seed 2'))
    const again = await stopOutput()
    expect(again.decision).toBe('block')
    expect(String(again.reason)).toContain('Launched without a Run (2)')
  })

  it('counts a Run registered by run exec or new-run against a launch, oldest first', async () => {
    await harness.run(pre('aster research run exec --experiment e -- python train.py'))
    await harness.run(post('python eval.py'))
    expect((await harness.run(stop())).stdout).toBe('{}\n')
    await harness.run(post('python train.py --seed 9'))
    expect((await stopOutput()).decision).toBe('block')
    await harness.run(
      pre(
        'node "$(aster research harness-path)" new-run --experiment e --name seed-9 --command "python train.py --seed 9"'
      )
    )
    await harness.run(post('python train.py --seed 10'))
    // Two Runs registered, three launches: one left.
    const left = await stopOutput()
    expect(left.decision).toBe('block')
    expect(String(left.reason)).toContain('Launched without a Run (1)')
  })

  it('records nothing for a launch that failed, was interrupted, or wraps run exec', async () => {
    await harness.run(
      capturedInput('PostToolUseFailure', 'Bash', {
        tool_input: { command: 'python train.py' },
        error: 'Exit code 1'
      })
    )
    await harness.run(post('python train.py --epochs 3', { ...RESPONSE, interrupted: true }))
    await harness.run(post('node cli.mjs run exec --experiment e -- python train.py'))
    await harness.run(post('sbatch job.sbatch # aster: allow-launch'))
    await harness.run(post('python plot_results.py'))
    expect((await harness.run(stop())).stdout).toBe('{}\n')
  })

  it('says nothing when the session launched nothing, and when the rules switch is off', async () => {
    expect((await harness.run(stop())).stdout).toBe('{}\n')
    await harness.run(post('python train.py'))
    const off = await harness.run(stop(), {
      ASTER_AGENT_HOOKS: 'compaction,trim,reread,loop,hints'
    })
    expect(off.stdout).toBe('{}\n')
    expect(off.ran).not.toContain('agent-rules')
    expect((await stopOutput()).decision).toBe('block')
  })

  it('only logs at shadow level', async () => {
    harness.services.rules = () =>
      RULES.map((rule) => (rule.check ? { ...rule, level: 'shadow' as const } : rule))
    await harness.run(post('python train.py'))
    expect((await harness.run(stop())).stdout).toBe('{}\n')
    const logged = [...harness.written.entries()].find(([path]) =>
      path.endsWith('rules-shadow.jsonl')
    )
    expect(logged?.[1]).toContain('"rule":"stop-with-unregistered-run"')
  })

  it('keeps a subagent launch in the session, so the main agent hears about it', async () => {
    await harness.run({ ...post('torchrun --nproc_per_node=2 train.py'), agent_id: 'sub-1' })
    expect((await stopOutput()).decision).toBe('block')
  })
})

describe('stop-with-unregistered-run fixtures', () => {
  for (const session of SESSIONS) {
    it(session.name, async () => {
      for (const step of session.steps) {
        if (step.pre) {
          await harness.run(pre(step.pre))
        } else if (step.post) {
          await harness.run(post(step.post))
        } else if (step.postFailure) {
          await harness.run(
            capturedInput('PostToolUseFailure', 'Bash', {
              tool_input: { command: step.postFailure },
              error: 'Exit code 1'
            })
          )
        } else if (step.postInterrupted) {
          await harness.run(post(step.postInterrupted, { ...RESPONSE, interrupted: true }))
        } else {
          const active = step.stopActive !== undefined
          const verdict = (await stopOutput(active ? { stop_hook_active: true } : {})).decision
          expect(verdict === 'block' ? 'block' : 'pass').toBe(step.stop ?? step.stopActive)
        }
      }
    })
  }
})

describe('registered Runs in a command', () => {
  it('counts run exec and new-run at command position, however the harness is called', () => {
    const one = [
      'aster research run exec --experiment e -- python train.py',
      'node "$(aster research harness-path)" run exec --preflight --experiment e -- python x.py',
      'node /opt/aster/research-harness/cli.mjs new-run --experiment e --name n',
      '/opt/aster/bin/aster research run exec --experiment e -- python train.py',
      'cd p && CUDA_VISIBLE_DEVICES=0 aster research run exec --experiment e -- python train.py',
      'for s in 1 2; do aster research run exec --experiment e -- python train.py --seed $s; done'
    ]
    for (const command of one) {
      expect(countRegisteredRuns(command)).toBe(1)
    }
    expect(
      countRegisteredRuns(
        'aster research run exec --experiment e -- a.py && aster research run exec --experiment e -- b.py'
      )
    ).toBe(2)
  })

  it('does not count a mention, a help request, or another command', () => {
    for (const command of [
      'echo "aster research run exec"',
      'grep -rn new-run docs/',
      'aster research run exec --help',
      'aster research run execute --experiment e',
      'aster research run list',
      'python train.py'
    ]) {
      expect(countRegisteredRuns(command)).toBe(0)
    }
  })
})

describe('unregisteredLaunches', () => {
  // The same cases as unregisteredLaunches in src/research-harness/research-agent-rules.test.mjs.
  const launches = [
    { at: '2026-12-14T05:02:00Z', command: 'python c.py' },
    { at: '2026-12-14T05:00:00Z', command: 'python a.py' },
    { at: '2026-12-14T05:01:00Z', command: 'python b.py' }
  ]
  it('lets each registered Run account for one launch, oldest first', () => {
    const commands = (runs: number) =>
      unregisteredLaunches(launches, runs).map((launch) => launch.command)
    expect(commands(0)).toEqual(['python a.py', 'python b.py', 'python c.py'])
    expect(commands(1)).toEqual(['python b.py', 'python c.py'])
    expect(commands(4)).toEqual([])
    expect(unregisteredLaunches([], 1)).toEqual([])
  })
})
