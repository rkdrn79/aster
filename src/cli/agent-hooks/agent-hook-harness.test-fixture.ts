import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatchAgentHook, type DispatchReport } from './dispatcher'
import { parseAgentRules, parseRouting } from './hook-data'
import type { AgentHookNotice, AgentHookServices, AsterCommandResult } from './hook-types'

const FIXTURES = join(__dirname, '__fixtures__')

/** Claude 2.1.309 hook inputs, captured from a real session (paths and ids replaced). */
export function capturedInputs(): Record<string, unknown>[] {
  return readFileSync(join(FIXTURES, 'claude-2.1.309-hook-inputs.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

export function capturedInput(
  event: string,
  tool?: string,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  const found = capturedInputs().find(
    (input) => input.hook_event_name === event && (tool === undefined || input.tool_name === tool)
  )
  if (!found) {
    throw new Error(`no captured ${event} ${tool ?? ''}`)
  }
  return { ...found, ...extra }
}

/** The captured PostToolUse of a Read, picked by file name (small.txt or train.log). */
export function capturedReadResult(fileName: string): Record<string, unknown> {
  const found = capturedInputs().find((input) => {
    const args = input.tool_input
    return (
      input.hook_event_name === 'PostToolUse' &&
      input.tool_name === 'Read' &&
      typeof args === 'object' &&
      args !== null &&
      'file_path' in args &&
      String(args.file_path).endsWith(fileName)
    )
  })
  if (!found) {
    throw new Error(`no captured Read of ${fileName}`)
  }
  return found
}

export function fixtureRouting() {
  return parseRouting(JSON.parse(readFileSync(join(FIXTURES, 'routing.fixture.json'), 'utf8')))
}

/** Placeholder reference texts (the real ones belong to the skill content wave). */
export function fixtureReferenceBody(skill: string, reference: string): string | null {
  try {
    return readFileSync(
      join(FIXTURES, 'skill-references', skill, 'references', `${reference}.md`),
      'utf8'
    )
      .replace(/^---\n[\s\S]*?\n---\n/, '')
      .replace(/^\n+/, '')
  } catch {
    return null
  }
}

export function fixtureRules() {
  return parseAgentRules(
    JSON.parse(readFileSync(join(FIXTURES, 'agent-rules.fixture.json'), 'utf8'))
  )
}

export type HookHarness = {
  stateDir: string
  env: Record<string, string>
  notices: AgentHookNotice[]
  asterCalls: string[][]
  asterResult: (args: string[]) => AsterCommandResult
  files: Map<string, { mtimeMs: number; size: number }>
  /** Folders that exist and are not empty (hasEntries). */
  dirs: Set<string>
  /** Text a hook reads whole (readText), by path. */
  texts: Map<string, string>
  written: Map<string, string>
  services: Partial<AgentHookServices>
  clock: { now: number }
  run(input: Record<string, unknown>, env?: Record<string, string>): Promise<DispatchReport>
  output(input: Record<string, unknown>): Promise<Record<string, unknown>>
  dispose(): void
}

/** Real dispatcher and handlers, real session store in a temp folder, fake side effects. */
export function createHookHarness(): HookHarness {
  const stateDir = mkdtempSync(join(tmpdir(), 'aster-agent-hook-'))
  const harness: HookHarness = {
    stateDir,
    env: { ORCA_PANE_KEY: 'tab-1:pane-1', ASTER_AGENT_HOOK_STATE_DIR: stateDir },
    notices: [],
    asterCalls: [],
    asterResult: () => ({ code: 1, stdout: '' }),
    files: new Map(),
    dirs: new Set(),
    texts: new Map(),
    written: new Map(),
    clock: { now: Date.UTC(2026, 11, 14, 5, 0, 0) },
    services: {},
    async run(input, env = {}) {
      return dispatchAgentHook({
        stdin: JSON.stringify(input),
        env: { ...harness.env, ...env },
        now: () => harness.clock.now,
        services: harness.services
      })
    },
    async output(input) {
      const result = await harness.run(input)
      return JSON.parse(result.stdout)
    },
    dispose() {
      rmSync(stateDir, { recursive: true, force: true })
    }
  }
  harness.services = {
    runAster: async (args) => {
      harness.asterCalls.push(args)
      return harness.asterResult(args)
    },
    notify: async (notice) => {
      harness.notices.push(notice)
    },
    statFile: (path) => harness.files.get(path) ?? null,
    writeFile: (path, content) => {
      harness.written.set(path, content)
      return true
    },
    appendLine: (path, line) => {
      harness.written.set(path, `${harness.written.get(path) ?? ''}${line}\n`)
    },
    readTail: () => null,
    hasEntries: (path) => harness.dirs.has(path),
    readText: (path) => harness.texts.get(path) ?? null,
    routing: fixtureRouting,
    rules: fixtureRules,
    referenceBody: fixtureReferenceBody
  }
  return harness
}
