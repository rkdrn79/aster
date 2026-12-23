import { existsSync } from 'node:fs'
import type { ChildProcess } from 'node:child_process'
import type { AsterCommandResult } from './hook-types'

// How a hook calls back into the `aster` CLI. `aster` runs the research harness as a child of its
// own, so ending `aster` alone left the harness orphaned (seen at 130-170% CPU for minutes after
// the hook gave up). Each call therefore gets its own process group, and the whole group is
// ended when the call times out and when this hook process exits, whichever comes first.

const MAX_CLI_OUTPUT_BYTES = 256 * 1024
/** After SIGTERM, a group that is still there this much later gets SIGKILL. */
const KILL_GRACE_MS = 1000

const running = new Set<ChildProcess>()
let exitHookInstalled = false

/** Ends `child` and everything it started: its process group on POSIX, its tree on Windows. */
async function endTree(child: ChildProcess, signal: NodeJS.Signals): Promise<void> {
  if (child.pid === undefined) {
    return
  }
  if (process.platform === 'win32') {
    const { spawnSync } = await import('node:child_process')
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
    return
  }
  try {
    process.kill(-child.pid, signal)
  } catch {
    // The group is already gone.
  }
}

function installExitHook(): void {
  if (exitHookInstalled) {
    return
  }
  exitHookInstalled = true
  // Why synchronous SIGKILL: an exit listener cannot wait, and nothing reads these calls any more.
  process.on('exit', () => {
    for (const child of running) {
      if (child.pid !== undefined && process.platform !== 'win32') {
        try {
          process.kill(-child.pid, 'SIGKILL')
        } catch {
          // Already gone.
        }
      }
    }
  })
}

/** Runs `aster <args>` and resolves with its exit code and stdout; never throws. */
export function createRunAster(command: () => string) {
  return async (
    args: string[],
    options: { cwd?: string; timeoutMs: number }
  ): Promise<AsterCommandResult> => {
    // Why lazy: child_process loads on every hook otherwise, and most hooks need none.
    const { spawn } = await import('node:child_process')
    installExitHook()
    return new Promise<AsterCommandResult>((resolve) => {
      let child: ChildProcess
      try {
        child = spawn(command(), args, {
          cwd: options.cwd && existsSync(options.cwd) ? options.cwd : undefined,
          // Why detached on POSIX: a new process group that one kill ends whole.
          detached: process.platform !== 'win32',
          stdio: ['ignore', 'pipe', 'ignore'],
          windowsHide: true
        })
      } catch {
        resolve({ code: null, stdout: '' })
        return
      }
      running.add(child)
      let stdout = ''
      let settled = false
      const settle = (result: AsterCommandResult): void => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          resolve(result)
        }
      }
      const giveUp = (): void => {
        settle({ code: null, stdout: '' })
        void endTree(child, 'SIGTERM')
        setTimeout(() => void endTree(child, 'SIGKILL'), KILL_GRACE_MS).unref()
      }
      const timer = setTimeout(giveUp, options.timeoutMs)
      child.stdout?.setEncoding('utf8')
      child.stdout?.on('data', (chunk: string) => {
        stdout += chunk
        if (Buffer.byteLength(stdout) > MAX_CLI_OUTPUT_BYTES) {
          giveUp()
        }
      })
      child.on('error', () => {
        running.delete(child)
        settle({ code: null, stdout: '' })
      })
      child.on('close', (code) => {
        running.delete(child)
        settle({ code, stdout })
      })
    })
  }
}
