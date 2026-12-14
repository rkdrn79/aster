#!/usr/bin/env node
// Entry for `~/.orca/agent-hooks/aster-agent-hook.cjs <event>`, started by the managed
// `aster-agent-hook.sh` wrapper. Lean on purpose: no CLI command table, no runtime client.
import { dispatchAgentHook } from './dispatcher'
import { neutralOutput } from './hook-output'

const STDIN_TIMEOUT_MS = 3000
/** Under Claude's per-hook timeout (10 s, 15 s for the brief events), so Claude never kills us. */
const HARD_DEADLINE_MS = 9000

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    const done = () => {
      clearTimeout(timer)
      resolve(Buffer.concat(chunks).toString('utf8'))
    }
    const timer = setTimeout(done, STDIN_TIMEOUT_MS)
    process.stdin.on('data', (chunk: Buffer) => chunks.push(chunk))
    process.stdin.on('end', done)
    process.stdin.on('error', done)
  })
}

function finish(text: string): void {
  process.stdout.write(text, () => process.exit(0))
}

async function main(): Promise<void> {
  const eventArg = process.argv[2]
  const deadline = setTimeout(() => finish(neutralOutput(eventArg)), HARD_DEADLINE_MS)
  try {
    const stdin = await readStdin()
    const result = await dispatchAgentHook({ eventArg, stdin, env: process.env })
    clearTimeout(deadline)
    finish(result.stdout)
  } catch {
    clearTimeout(deadline)
    finish(neutralOutput(eventArg))
  }
}

void main()
