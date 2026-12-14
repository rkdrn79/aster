// A scripted session through the installed wrapper and the real bundle, on the rules Aster ships:
// the Stop rule, deny escalation, the auto-watch nudge and the loop guard's repeat detectors. No
// model and no network beyond a loopback server standing in for Aster's hook server.
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AGENT_HOOK_NOTICE_PATHNAME } from '../../shared/agent-hook-notice'
import { AGENT_HOOK_RUNTIME_BUNDLE } from './agent-hook-runtime-bundle.generated'
import { getAgentHookWrapperScript } from './agent-hook-runtime-script'

const ROOT = join(__dirname, '..', '..', '..')
const captured = readFileSync(
  join(ROOT, 'src', 'cli', 'agent-hooks', '__fixtures__', 'claude-2.1.309-hook-inputs.jsonl'),
  'utf8'
)
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line))
const SHIPPED_RULES = join(ROOT, 'resources', 'agent-rules.json')
const RESPONSE = { stdout: 'ok', stderr: '', interrupted: false, isImage: false }

let home = ''
let server: Server
let port = 0
const notices: Record<string, string>[] = []

function payload(event: string, tool: string | undefined, extra: Record<string, unknown>): string {
  const found = captured.find(
    (input) => input.hook_event_name === event && (!tool || input.tool_name === tool)
  )
  return JSON.stringify({ ...found, ...extra })
}

function run(event: string, input: string, session: string) {
  const started = performance.now()
  const result = spawnSync(
    '/bin/sh',
    [join(home, '.orca', 'agent-hooks', 'aster-agent-hook.sh'), event],
    {
      input: input.replace(/11111111-1111-4111-8111-111111111111/g, session),
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH ?? '/usr/bin:/bin',
        HOME: home,
        ASTER_AGENT_HOOK_STATE_DIR: join(home, 'state'),
        ASTER_AGENT_HOOK_RULES_FILE: SHIPPED_RULES,
        ASTER_AGENT_HOOK_NODE: process.execPath,
        ORCA_PANE_KEY: 'tab-1:pane-1',
        ORCA_AGENT_HOOK_PORT: String(port),
        ORCA_AGENT_HOOK_TOKEN: 'replay-token'
      }
    }
  )
  return { out: JSON.parse(result.stdout || '{}'), ms: performance.now() - started }
}

const bash = (event: string, command: string, extra: Record<string, unknown> = {}) =>
  payload(event, 'Bash', {
    tool_input: { command },
    tool_use_id: `${event}-${command}`,
    ...(event === 'PostToolUse' ? { tool_response: RESPONSE } : {}),
    ...extra
  })
function specific(out: Record<string, unknown>): Record<string, unknown> {
  const value = out.hookSpecificOutput
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {}
}

beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), 'aster-agent-hook-replay-'))
  const dir = join(home, '.orca', 'agent-hooks')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'aster-agent-hook.sh'), getAgentHookWrapperScript())
  chmodSync(join(dir, 'aster-agent-hook.sh'), 0o755)
  writeFileSync(join(dir, 'aster-agent-hook.cjs'), AGENT_HOOK_RUNTIME_BUNDLE)
  server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      if (
        request.url === AGENT_HOOK_NOTICE_PATHNAME &&
        request.headers['x-orca-agent-hook-token'] === 'replay-token'
      ) {
        notices.push(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      }
      response.writeHead(204).end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  port = typeof address === 'object' && address ? address.port : 0
})

afterAll(() => {
  server.close()
  rmSync(home, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('hook follow-ups, scripted session', () => {
  it('blocks Stop once for a launch with no Run, then lets the agent finish', () => {
    const session = 'replay-stop'
    run(
      'PostToolUse',
      bash('PostToolUse', 'nohup python train.py --lr 3e-4 > out.log 2>&1 &'),
      session
    )
    const blocked = run('Stop', payload('Stop', undefined, {}), session).out
    expect(blocked.decision).toBe('block')
    expect(String(blocked.reason)).toContain('stop-with-unregistered-run')
    expect(String(blocked.reason)).toContain('python train.py --lr 3e-4')
    expect(
      run('Stop', payload('Stop', undefined, { stop_hook_active: true }), session).out
    ).toEqual({})
    expect(run('Stop', payload('Stop', undefined, {}), session).out).toEqual({})
  })

  it('stops repeating a deny on the third try and tells the person through the notice route', async () => {
    const session = 'replay-deny'
    const edit = payload('PreToolUse', 'Edit', {
      tool_input: {
        file_path: '/work/project/eval/sealed/final.json',
        old_string: 'a',
        new_string: 'b'
      }
    })
    const reasons = [1, 2, 3].map(() =>
      String(specific(run('PreToolUse', edit, session).out).permissionDecisionReason)
    )
    expect(reasons[0]).toContain('Fix:')
    expect(reasons[1]).toContain('Fix:')
    expect(reasons[2]).toContain('attempt 3 of the exact same Edit call')
    expect(reasons[2]).not.toContain('Fix:')
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(notices.map((notice) => notice.kind)).toEqual(['rule-escalation'])
    expect(notices[0].paneKey).toBe('tab-1:pane-1')
  })

  it('hands the agent the wait command at the second unchanged job status', () => {
    const session = 'replay-watch'
    const poll = (elapsed: string) =>
      payload('PostToolUse', 'Bash', {
        tool_input: { command: 'squeue -j 4242' },
        tool_response: { ...RESPONSE, stdout: `JOBID ST TIME\n4242 R ${elapsed}` }
      })
    // The skill hint for a status read may ride along; the nudge itself waits for the second result.
    const first = String(specific(run('PostToolUse', poll('0:10'), session).out).additionalContext)
    expect(first).not.toContain('has shown the same status')
    const second = String(specific(run('PostToolUse', poll('3:30'), session).out).additionalContext)
    expect(second).toContain('Job 4242 has shown the same status 2 checks in a row')
    expect(second).toContain('`aster research wait --job 4242` with run_in_background: true')
  })

  it('notes an A-B-A-B cycle with the same results, once', () => {
    const session = 'replay-cycle'
    const seen = Array.from(
      { length: 7 },
      (_, index) =>
        specific(
          run(
            'PostToolUse',
            payload('PostToolUse', 'Bash', {
              tool_input: { command: index % 2 === 0 ? 'cat a.json' : 'python check.py' },
              tool_response: { ...RESPONSE, stdout: index % 2 === 0 ? 'A' : 'B' }
            }),
            session
          ).out
        ).additionalContext
    )
    expect(seen.slice(0, 5).every((text) => text === undefined)).toBe(true)
    expect(String(seen[5])).toContain('cycle of 2 tool calls')
    expect(seen[6]).toBeUndefined()
  })

  it('adds little latency to PostToolUse and Stop', () => {
    const median = (samples: number[]) =>
      samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)]
    const poll = payload('PostToolUse', 'Bash', {
      tool_input: { command: 'squeue -j 99' },
      tool_response: { ...RESPONSE, stdout: 'JOBID ST\n99 R' }
    })
    const stop = payload('Stop', undefined, {})
    const bare: number[] = []
    const post: number[] = []
    const stops: number[] = []
    run('PostToolUse', poll, 'replay-latency')
    for (let index = 0; index < 10; index++) {
      const started = performance.now()
      spawnSync(process.execPath, ['-e', '0'])
      bare.push(performance.now() - started)
      post.push(run('PostToolUse', poll, 'replay-latency').ms)
      stops.push(run('Stop', stop, 'replay-latency').ms)
    }
    const addedPost = median(post) - median(bare)
    const addedStop = median(stops) - median(bare)
    console.info(
      `[agent-hook latency] PostToolUse Bash p50 +${addedPost.toFixed(1)} ms; Stop p50 +${addedStop.toFixed(1)} ms (bare node start ${median(bare).toFixed(1)} ms)`
    )
    expect(addedPost).toBeLessThan(100)
    expect(addedStop).toBeLessThan(100)
  })
})
