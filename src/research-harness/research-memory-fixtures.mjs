import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { proposeMemory } from './research-memory-store.mjs'

// Shared by the memory tests: a throwaway project, the harness CLI as a person (no agent env), a fake clock.

const cli = path.join(import.meta.dirname, 'cli.mjs')
const noAgent = {
  ORCA_AGENT_SESSION_ID: '',
  ORCA_TERMINAL_HANDLE: '',
  ORCA_PANE_KEY: '',
  ORCA_AGENT_PANE: '',
  CLAUDECODE: '',
  CLAUDE_CODE_ENTRYPOINT: '',
  CLAUDE_CODE_SESSION_ID: '',
  CODEX_THREAD_ID: '',
  CODEX_SANDBOX: '',
  AI_AGENT: ''
}
export const DAY = 24 * 60 * 60 * 1000
export const T0 = new Date('2026-12-01T09:00:00.000Z')
export const after = (days) => new Date(T0.getTime() + days * DAY)

export function harness(args, { cwd, env = {} }) {
  const child = spawn(process.execPath, [cli, ...args], {
    cwd,
    env: { ...process.env, ...noAgent, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => (stdout += chunk))
  child.stderr.on('data', (chunk) => (stderr += chunk))
  return new Promise((resolve) => child.on('close', (code) => resolve({ code, stdout, stderr })))
}

export async function ok(args, options) {
  const result = await harness(args, options)
  assert.equal(result.code, 0, `${args.join(' ')}\n${result.stderr}${result.stdout}`)
  return result
}

export async function withProject(task) {
  const project = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-memory-')))
  try {
    await ok(['init'], { cwd: project })
    await ok(['experiment', '--name', 'LoRA rank'], { cwd: project })
    await ok(['experiment', '--name', 'Data mix'], { cwd: project })
    await task(project)
  } finally {
    await rm(project, { recursive: true, force: true })
  }
}

export const propose = (project, input, now = T0) => proposeMemory(project, input, { now, env: {} })
export const refusal = (promise, code) =>
  assert.rejects(promise, (error) => error.code === `refused_${code}`, `expected refused_${code}`)
