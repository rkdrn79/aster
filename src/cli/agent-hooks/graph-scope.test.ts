import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from './agent-hook-harness.test-fixture'
import { bashWriteTargets } from './graph-scope'
import { parseAgentRules } from './hook-data'

const USER_DATA = '/home/me/.config/Aster'
const PROJECT = '/work/demo-project'
const SESSION = 'claude_1234'
const SCOPE_FILE = join(USER_DATA, 'research', 'graph-scopes', `${SESSION}.json`)
const HANDOFF = `${PROJECT}/.aster/graphs/ablate/stats.md`

/** The rules this build ships, so the fixtures exercise the real rule. */
function shippedRules() {
  return parseAgentRules(
    JSON.parse(readFileSync(join(__dirname, '../../../resources/agent-rules.json'), 'utf8'))
  )
}

let harness: HookHarness

beforeEach(() => {
  harness = createHookHarness()
  harness.services.rules = shippedRules
  harness.env = { ...harness.env, ORCA_AGENT_SESSION_ID: SESSION, ORCA_USER_DATA_PATH: USER_DATA }
  harness.texts.set(
    SCOPE_FILE,
    JSON.stringify({
      schema: 'aster_graph_scope/v1',
      project: PROJECT,
      graphId: 'ablate',
      nodeId: 'stats',
      writeScope: ['analysis/', 'figures/*.py'],
      handoff: HANDOFF
    })
  )
})

afterEach(() => harness.dispose())

function write(filePath: string): Record<string, unknown> {
  // Why the Bash capture: the fixture holds no Write; the input shape is the same apart from the tool.
  return capturedInput('PreToolUse', 'Bash', {
    tool_name: 'Write',
    cwd: PROJECT,
    tool_input: { file_path: filePath, content: 'x' }
  })
}

function bash(command: string): Record<string, unknown> {
  return capturedInput('PreToolUse', 'Bash', { cwd: PROJECT, tool_input: { command } })
}

async function decision(
  input: Record<string, unknown>
): Promise<{ decision?: string; reason?: string }> {
  const output = await harness.output(input)
  const specific: unknown = output.hookSpecificOutput
  const field = (name: string): string | undefined => {
    const value: unknown =
      typeof specific === 'object' && specific !== null ? Reflect.get(specific, name) : undefined
    return typeof value === 'string' ? value : undefined
  }
  return { decision: field('permissionDecision'), reason: field('permissionDecisionReason') }
}

describe('graph-node-write-scope', () => {
  it('lets a node write inside its scope and its own handoff', async () => {
    expect((await decision(write(`${PROJECT}/analysis/seeds.md`))).decision).toBeUndefined()
    expect((await decision(write(`${PROJECT}/figures/plot_loss.py`))).decision).toBeUndefined()
    expect((await decision(write(HANDOFF))).decision).toBeUndefined()
  })

  it('denies a write inside the project but outside the scope, naming the path', async () => {
    const denied = await decision(write(`${PROJECT}/paper/main.tex`))
    expect(denied.decision).toBe('deny')
    expect(denied.reason).toMatch(
      /^Aster rule graph-node-write-scope: This chat runs one node of a research graph/
    )
    expect(denied.reason).toContain(`(blocked path: ${PROJECT}/paper/main.tex)`)
    expect((await decision(write(`${PROJECT}/figures/sub/plot.py`))).decision).toBe(undefined)
    expect((await decision(write(`${PROJECT}/figures/plot.png`))).decision).toBe('deny')
  })

  it('reads shell redirects and tee, and leaves temporary files outside the project alone', async () => {
    expect((await decision(bash('python stats.py > analysis/out.txt'))).decision).toBeUndefined()
    expect((await decision(bash('echo 0.91 >> paper/sections/results.tex'))).decision).toBe('deny')
    expect((await decision(bash('python run.py 2>&1 | tee -a logs/run.log'))).decision).toBe('deny')
    expect(
      (await decision(bash('python run.py > /tmp/scratch.txt 2>/dev/null'))).decision
    ).toBeUndefined()
    expect((await decision(write('/tmp/notes.md'))).decision).toBeUndefined()
    expect((await decision(bash('grep -n acc analysis/out.txt'))).decision).toBeUndefined()
  })

  it('checks nothing for a chat that is no graph worker', async () => {
    harness.texts.delete(SCOPE_FILE)
    expect((await decision(write(`${PROJECT}/paper/main.tex`))).decision).toBeUndefined()
    harness.texts.set(SCOPE_FILE, '{not json')
    expect((await decision(write(`${PROJECT}/paper/main.tex`))).decision).toBeUndefined()
  })

  it('finds the files a shell command writes', () => {
    expect(
      bashWriteTargets('a > x.txt && b >> "y z.md"; c 2> err.log; d >&2; e > /dev/null')
    ).toEqual(['x.txt', 'y z.md', 'err.log'])
    expect(bashWriteTargets('make | tee build.log other.log')).toEqual(['build.log', 'other.log'])
    expect(bashWriteTargets('cat a.txt')).toEqual([])
  })
})
