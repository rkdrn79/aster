import { spawn } from 'node:child_process'
import { HarnessError } from './research-harness-error.mjs'

const RPC_TIMEOUT_MS = 12 * 60_000
const MAX_STDOUT_BYTES = 8 * 1024 * 1024

function cliCommand() {
  return process.env.ORCA_CLI_COMMAND?.trim() || 'aster'
}

/**
 * Runs one `aster research remote-run <step>` (the way to the Aster desktop or the relay) and
 * returns its parsed result, or throws the plain reason it did not answer.
 */
export async function callAster(step, requestFile) {
  const command = cliCommand()
  const args = ['research', 'remote-run', step, '--request-file', requestFile, '--json']
  const { code, stdout, stderr, missing } = await new Promise((resolve) => {
    let child
    try {
      child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    } catch {
      resolve({ code: null, stdout: '', stderr: '', missing: true })
      return
    }
    let out = ''
    let err = ''
    const timer = setTimeout(() => child.kill('SIGTERM'), RPC_TIMEOUT_MS)
    child.stdout.on('data', (chunk) => {
      if (out.length < MAX_STDOUT_BYTES) {
        out += chunk
      }
    })
    child.stderr.on('data', (chunk) => {
      err += chunk
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: null, stdout: out, stderr: error.message, missing: error.code === 'ENOENT' })
    })
    child.on('close', (exitCode) => {
      clearTimeout(timer)
      resolve({ code: exitCode, stdout: out, stderr: err, missing: false })
    })
  })
  if (missing) {
    throw new HarnessError(
      'remote_no_aster_cli',
      `The ${command} command is not on this host's PATH, and it is how a Run reaches the Aster desktop. Run this from an Aster terminal, or run it here without --on.`
    )
  }
  const lastLine = stdout.trim().split('\n').at(-1) ?? ''
  let body
  try {
    body = JSON.parse(lastLine)
  } catch {
    body = null
  }
  if (body?.ok === true && body.result !== undefined) {
    return body.result
  }
  const message =
    body?.error?.message ??
    (stderr.trim().split('\n').at(-1) || `${command} exited ${code ?? 'without an answer'}`)
  throw new HarnessError('remote_request_failed', message)
}
