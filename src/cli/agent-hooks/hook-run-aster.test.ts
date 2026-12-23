import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AGENT_HOOK_RUNTIME_BUNDLE } from '../../main/claude/agent-hook-runtime-bundle.generated'
import { getAgentHookWrapperScript } from '../../main/claude/agent-hook-runtime-script'
import { createRunAster } from './hook-run-aster'

// The orphan that burned a GPU server's CPU: the hook gave up on `aster research state brief`,
// killed `aster`, and the harness `aster` had started ran on for minutes with parent PID 1.

const REPO = join(__dirname, '..', '..', '..')
let dir = ''
let pids = ''
let fakeAster = ''

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function startedPids(): number[] {
  try {
    return readFileSync(pids, 'utf8').split('\n').filter(Boolean).map(Number)
  } catch {
    return []
  }
}

async function waitFor(check: () => boolean, ms = 4000): Promise<boolean> {
  const until = Date.now() + ms
  while (Date.now() < until) {
    if (check()) {
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return check()
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aster-hook-orphans-'))
  pids = join(dir, 'pids')
  fakeAster = join(dir, 'aster')
  // Stands in for `aster`: starts a long "harness" child, then waits on it, as the CLI does.
  writeFileSync(
    fakeAster,
    `#!/bin/sh\nsh -c 'echo $$ >> "$0"; exec sleep 60' ${JSON.stringify(pids)} &\necho $$ >> ${JSON.stringify(pids)}\nwait\n`
  )
  chmodSync(fakeAster, 0o755)
})

afterEach(() => {
  for (const pid of startedPids()) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Gone, as it should be.
    }
  }
  rmSync(dir, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('aster calls from a hook', () => {
  it('ends the CLI and the harness it started when the call times out', async () => {
    const runAster = createRunAster(() => fakeAster)
    // Why not shorter: under a loaded test run the fake needs time to start its child.
    const result = await runAster(['research', 'state', 'brief'], { timeoutMs: 2500 })
    expect(result).toEqual({ code: null, stdout: '' })
    expect(await waitFor(() => startedPids().length === 2)).toBe(true)
    expect(await waitFor(() => startedPids().every((pid) => !alive(pid)))).toBe(true)
  })

  it('ends a call still running when the hook process exits', async () => {
    const script = join(dir, 'hook.ts')
    writeFileSync(
      script,
      `import { createRunAster } from ${JSON.stringify(join(__dirname, 'hook-run-aster.ts'))}\n` +
        `import { readFileSync } from 'node:fs'\n` +
        `void createRunAster(() => ${JSON.stringify(fakeAster)})(['x'], { timeoutMs: 60_000 })\n` +
        `const started = () => { try { return readFileSync(${JSON.stringify(pids)}, 'utf8').trim().split('\\n').length } catch { return 0 } }\n` +
        `setInterval(() => started() >= 2 && process.exit(0), 50)\n`
    )
    const hook = spawnSync(join(REPO, 'node_modules', '.bin', 'tsx'), [script], {
      encoding: 'utf8',
      timeout: 20_000
    })
    expect(hook.status).toBe(0)
    expect(startedPids()).toHaveLength(2)
    expect(await waitFor(() => startedPids().every((pid) => !alive(pid)))).toBe(true)
  })

  it('leaves no harness behind when the brief hook gives up on a stuck CLI', async () => {
    const home = join(dir, 'home')
    const hooks = join(home, '.orca', 'agent-hooks')
    mkdirSync(hooks, { recursive: true })
    const wrapper = join(hooks, 'aster-agent-hook.sh')
    writeFileSync(wrapper, getAgentHookWrapperScript())
    chmodSync(wrapper, 0o755)
    writeFileSync(join(hooks, 'aster-agent-hook.cjs'), AGENT_HOOK_RUNTIME_BUNDLE)
    const started = Date.now()
    const hook = spawn('/bin/sh', [wrapper, 'SessionStart'], {
      env: {
        PATH: process.env.PATH ?? '/usr/bin:/bin',
        HOME: home,
        ORCA_PANE_KEY: 'tab-1:pane-1',
        ASTER_AGENT_HOOK_STATE_DIR: join(home, 'state'),
        ASTER_AGENT_HOOK_NODE: process.execPath,
        ASTER_AGENT_HOOK_CLI: fakeAster
      },
      stdio: ['pipe', 'pipe', 'ignore']
    })
    let stdout = ''
    hook.stdout.on('data', (chunk) => (stdout += chunk))
    hook.stdin.end(
      JSON.stringify({
        hook_event_name: 'SessionStart',
        source: 'compact',
        session_id: 's-1',
        cwd: dir
      })
    )
    const status = await new Promise((resolve) => hook.on('close', resolve))
    expect(status).toBe(0)
    expect(stdout.trim()).toBe('{}')
    expect(Date.now() - started).toBeLessThan(9000)
    expect(startedPids()).toHaveLength(2)
    expect(await waitFor(() => startedPids().every((pid) => !alive(pid)))).toBe(true)
  }, 20_000)
})
