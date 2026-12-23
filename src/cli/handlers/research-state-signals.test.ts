import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// `aster research state brief` runs the harness as its child; ending the CLI must end it too.

const REPO = join(__dirname, '..', '..', '..')
let dir = ''

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function waitFor(check: () => boolean, ms = 5000): Promise<boolean> {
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
  dir = mkdtempSync(join(tmpdir(), 'aster-run-harness-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('runHarness', () => {
  it('passes SIGTERM on to the harness, so it never outlives the CLI', async () => {
    const pidFile = join(dir, 'harness.pid')
    const harness = join(dir, 'harness.mjs')
    writeFileSync(
      harness,
      `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(pidFile)}, String(process.pid))\nsetTimeout(() => {}, 60_000)\n`
    )
    const script = join(dir, 'cli.ts')
    writeFileSync(
      script,
      `import { runHarness } from ${JSON.stringify(join(__dirname, 'research-state.ts'))}\n` +
        `void runHarness(['state', 'brief'], ${JSON.stringify(dir)}, null, ${JSON.stringify(harness)}).then((code) => { process.exitCode = code })\n`
    )
    const cli = spawn(process.execPath, ['--import', 'tsx', script], {
      cwd: REPO,
      stdio: 'ignore'
    })
    expect(await waitFor(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8') !== '')).toBe(
      true
    )
    const harnessPid = Number(readFileSync(pidFile, 'utf8'))
    cli.kill('SIGTERM')
    const code = await new Promise((resolve) => cli.on('close', resolve))
    expect(code).toBe(1)
    expect(await waitFor(() => !alive(harnessPid))).toBe(true)
  }, 20_000)
})
