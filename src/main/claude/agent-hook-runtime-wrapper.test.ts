import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AGENT_HOOK_RUNTIME_BUNDLE } from './agent-hook-runtime-bundle.generated'
import { getAgentHookWrapperScript } from './agent-hook-runtime-script'

const FIXTURES = join(__dirname, '..', '..', 'cli', 'agent-hooks', '__fixtures__')
const captured = readFileSync(join(FIXTURES, 'claude-2.1.309-hook-inputs.jsonl'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line))

function payload(event: string, tool?: string, extra: Record<string, unknown> = {}): string {
  const found = captured.find(
    (input) => input.hook_event_name === event && (!tool || input.tool_name === tool)
  )
  return JSON.stringify({ ...found, ...extra })
}

let home = ''
let wrapper = ''

function run(event: string, input: string, env: Record<string, string> = {}) {
  const started = performance.now()
  const result = spawnSync('/bin/sh', [wrapper, event], {
    input,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      HOME: home,
      ASTER_AGENT_HOOK_STATE_DIR: join(home, 'state'),
      ASTER_AGENT_HOOK_RULES_FILE: join(FIXTURES, 'agent-rules.fixture.json'),
      ASTER_AGENT_HOOK_NODE: process.execPath,
      ...env
    }
  })
  return { stdout: result.stdout, status: result.status, ms: performance.now() - started }
}

const ASTER = { ORCA_PANE_KEY: 'tab-1:pane-1' }

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), 'aster-agent-hook-wrapper-'))
  const dir = join(home, '.orca', 'agent-hooks')
  mkdirSync(dir, { recursive: true })
  wrapper = join(dir, 'aster-agent-hook.sh')
  writeFileSync(wrapper, getAgentHookWrapperScript())
  chmodSync(wrapper, 0o755)
  writeFileSync(join(dir, 'aster-agent-hook.cjs'), AGENT_HOOK_RUNTIME_BUNDLE)
})

afterAll(() => {
  rmSync(home, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('agent hook wrapper and bundle', () => {
  it('answers neutrally outside Aster sessions, and with nothing on PreCompact', () => {
    expect(run('PreToolUse', payload('PreToolUse', 'Bash')).stdout).toBe('{}\n')
    expect(run('PreCompact', payload('PreCompact')).stdout).toBe('')
    expect(run('Bogus', '{}', ASTER).stdout).toBe('{}\n')
  })

  it('does not start Node when every family of the event is off, Stop included', () => {
    const marker = join(home, 'node-started')
    const fakeNode = join(home, 'fake-node')
    writeFileSync(
      fakeNode,
      `#!/bin/sh\ntouch ${JSON.stringify(marker)}\ncat >/dev/null\nprintf '{}\\n'\n`
    )
    chmodSync(fakeNode, 0o755)
    const env = { ...ASTER, ASTER_AGENT_HOOK_NODE: fakeNode }
    expect(
      run('PreCompact', payload('PreCompact'), { ...env, ASTER_AGENT_HOOKS: 'trim,loop' }).stdout
    ).toBe('')
    // Stop belongs to the rules switch: with it off the wrapper never starts Node.
    expect(run('Stop', payload('Stop'), { ...env, ASTER_AGENT_HOOKS: 'trim,loop' }).stdout).toBe(
      '{}\n'
    )
    expect(run('PostToolUse', payload('PostToolUse', 'TodoWrite'), env).stdout).toBe('{}\n')
    expect(existsSync(marker)).toBe(false)
    run('Stop', payload('Stop'), env)
    expect(existsSync(marker)).toBe(true)
    rmSync(marker)
    // Why Node for an edit: a file edited can trigger a skill reference.
    run('PostToolUse', payload('PostToolUse', 'Edit'), env)
    expect(existsSync(marker)).toBe(true)
    rmSync(marker)
    run('PreToolUse', payload('PreToolUse', 'Bash'), env)
    expect(existsSync(marker)).toBe(true)
  })

  it('fails open when the runtime is missing or broken', () => {
    const input = payload('PreToolUse', 'Bash')
    expect(
      run('PreToolUse', input, {
        ...ASTER,
        ASTER_AGENT_HOOK_NODE: '/nonexistent',
        PATH: '/usr/bin:/bin'
      }).stdout
    ).toBe('{}\n')
    const broken = join(home, 'broken-node')
    writeFileSync(broken, '#!/bin/sh\ncat >/dev/null\nexit 3\n')
    chmodSync(broken, 0o755)
    const result = run('PreToolUse', input, { ...ASTER, ASTER_AGENT_HOOK_NODE: broken })
    expect(result).toMatchObject({ stdout: '{}\n', status: 0 })
  })

  it('runs the real bundle end to end: a rule denies, a long result is trimmed', () => {
    const deny = run(
      'PreToolUse',
      payload('PreToolUse', 'Bash', { tool_input: { command: 'python train.py' } }),
      ASTER
    )
    expect(JSON.parse(deny.stdout).hookSpecificOutput).toMatchObject({
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny'
    })
    const stdout = Array.from({ length: 500 }, (_, i) => `line ${i}`).join('\n')
    const trimmed = run(
      'PostToolUse',
      payload('PostToolUse', 'Bash', {
        tool_response: {
          stdout,
          stderr: '',
          interrupted: false,
          isImage: false,
          noOutputExpected: false
        }
      }),
      ASTER
    )
    const updated = JSON.parse(trimmed.stdout).hookSpecificOutput.updatedToolOutput
    expect(updated.stdout).toContain('line 499')
    expect(updated.stdout.length).toBeLessThan(4096)
  })

  it('adds little latency to a typical tool call', () => {
    const input = payload('PreToolUse', 'Read')
    const median = (samples: number[]) =>
      samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)]
    run('PreToolUse', input, ASTER)
    const bare: number[] = []
    const hook: number[] = []
    // Interleaved, so a burst of load on the box hits both series alike.
    for (let index = 0; index < 10; index++) {
      const started = performance.now()
      spawnSync(process.execPath, ['-e', '0'])
      bare.push(performance.now() - started)
      hook.push(run('PreToolUse', input, ASTER).ms)
    }
    const added = median(hook) - median(bare)
    console.info(
      `[agent-hook latency] PreToolUse via sh + node: p50 ${median(hook).toFixed(1)} ms; bare node start p50 ${median(bare).toFixed(1)} ms; added ${added.toFixed(1)} ms`
    )
    // The target is 150 ms in all on an idle machine (measured ~55 ms); what the hook adds over
    // starting Node at all is the part this code controls.
    expect(added).toBeLessThan(100)
  })
})
