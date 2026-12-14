import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import {
  createHookHarness,
  capturedInput,
  type HookHarness
} from '../agent-hook-harness.test-fixture'
import { parseAgentRules } from '../hook-data'
import { readRecord, type HookInput } from '../hook-types'
import { fillFixPlaceholders, ruleMatches } from './agent-rules'

// The rules P1-H ships (resources/agent-rules.json, built from agent-rules.yaml) must behave under
// this runtime's matcher exactly as H's own fixtures say they do.
const RESOURCES = join(__dirname, '..', '..', '..', '..', 'resources')
const RULES = parseAgentRules(JSON.parse(readFileSync(join(RESOURCES, 'agent-rules.json'), 'utf8')))
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the repo's own rules file; a changed layout fails this test.
const SOURCE = parse(readFileSync(join(RESOURCES, 'agent-rules.yaml'), 'utf8')) as {
  rules: {
    id: string
    when: string
    fixtures: { bad: Record<string, string>[]; ok: Record<string, string>[] }
  }[]
}

function eventInput(when: string, event: Record<string, string>): HookInput {
  if (when === 'run') {
    return { tool_name: 'Bash', tool_input: { command: event.command } }
  }
  if (when === 'write') {
    return {
      tool_name: 'Write',
      tool_input: { file_path: event.path, ...(event.content ? { content: event.content } : {}) }
    }
  }
  if (when === 'read') {
    return { tool_name: 'Read', tool_input: { file_path: event.path } }
  }
  return {
    tool_name: event.tool,
    ...(event.content ? { last_assistant_message: event.content } : {})
  }
}

describe('agent-rules.json under the hook runtime matcher', () => {
  it('loads every rule', () => {
    expect(RULES.map((rule) => rule.id)).toEqual(SOURCE.rules.map((rule) => rule.id))
  })

  for (const source of SOURCE.rules) {
    describe(source.id, () => {
      const rule = RULES.find((entry) => entry.id === source.id)
      it('matches every bad fixture that needs no session check', () => {
        for (const event of source.fixtures.bad) {
          // A rule with a named check cannot match here until the runtime implements the check.
          expect(rule && ruleMatches(rule, eventInput(source.when, event))).toBe(!rule?.check)
        }
      })
      it('matches no ok fixture', () => {
        for (const event of source.fixtures.ok) {
          expect(rule && ruleMatches(rule, eventInput(source.when, event))).toBe(false)
        }
      })
    })
  }

  it('ships the Stop rule at warn, with the unregistered-run check the runtime implements', () => {
    const stop = RULES.find((rule) => rule.id === 'stop-with-unregistered-run')
    expect(stop?.check).toBe('unregistered-run')
    expect(stop?.level).toBe('warn')
    // Its patterns alone never match a tool call: the check needs the session's launches and Runs.
    expect(stop && ruleMatches(stop, { tool_name: 'Stop' })).toBe(false)
  })
})

describe('agent-rules.json through the dispatcher', () => {
  let harness: HookHarness
  beforeEach(() => {
    harness = createHookHarness()
    harness.services.rules = () => RULES
    // Skill hints have their own tests; here only the rules answer.
    harness.services.routing = () => []
  })
  afterEach(() => harness.dispose())

  async function specific(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    const { stdout } = await harness.run(input)
    return readRecord(readRecord(JSON.parse(stdout))?.hookSpecificOutput) ?? {}
  }

  const edit = (file: string, newString: string) =>
    capturedInput('PreToolUse', 'Edit', {
      tool_input: { file_path: file, old_string: 'TBD', new_string: newString }
    })

  it('does not warn on an ordinary .tex write, only on one that states a result number', async () => {
    const quiet = [
      'We train for 100 epochs on 8 GPUs; see Table 2 and Section 3.1.',
      '\\includegraphics[width=0.9\\linewidth]{figs/overview.pdf}',
      '\\usepackage[margin=0.75in]{geometry}',
      '\\renewcommand{\\arraystretch}{1.2}'
    ]
    for (const text of quiet) {
      expect(await specific(edit('/work/project/paper/main.tex', text))).toEqual({})
    }
    const write = capturedInput('PreToolUse', 'Edit', {
      tool_name: 'Write',
      tool_input: { file_path: '/work/project/paper/intro.tex', content: 'No numbers here.' }
    })
    expect(await specific(write)).toEqual({})
    const noisy = await specific(
      edit('/work/project/paper/main.tex', 'Ours reaches 83.4 accuracy.')
    )
    expect(String(noisy.additionalContext)).toContain(
      'Aster rule manuscript-number-without-claim (warning)'
    )
    expect(noisy.permissionDecision).toBeUndefined()
  })

  it('reads the text a MultiEdit writes, not only the first edit', async () => {
    const multi = capturedInput('PreToolUse', 'Edit', {
      tool_name: 'MultiEdit',
      tool_input: {
        file_path: '/work/project/paper/main.tex',
        edits: [
          { old_string: 'a', new_string: 'plain words' },
          { old_string: 'b', new_string: 'a gain of 12\\% over the baseline' }
        ]
      }
    })
    expect(String((await specific(multi)).additionalContext)).toContain('claim add')
  })

  it('fills {path} and {command} in the fix', async () => {
    const out = await specific(edit('/work/project/paper/main.tex', 'accuracy 91.4'))
    expect(String(out.additionalContext)).toContain('--file /work/project/paper/main.tex')
    expect(String(out.additionalContext)).not.toContain('{path}')
    const launch = await specific(
      capturedInput('PreToolUse', 'Bash', {
        tool_input: { command: 'python train.py --lr 3e-4 --tag $&' }
      })
    )
    const text = String(launch.additionalContext)
    expect(text).toContain('Aster rule launch-outside-run-exec (warning)')
    expect(text).toContain('-- python train.py --lr 3e-4 --tag $&')
    expect(text).not.toContain('{command}')
  })

  it('denies a write into a sealed folder with the fix', async () => {
    const sealed = await specific(edit('/work/project/eval/sealed/final.json', '{}'))
    expect(sealed.permissionDecision).toBe('deny')
    expect(String(sealed.permissionDecisionReason)).toContain('run attach-artifact')
  })

  it('ignores a tool literally named Stop in PreToolUse: only the Stop event runs its check', async () => {
    const stopTool = capturedInput('PreToolUse', 'Bash', { tool_name: 'Stop', tool_input: {} })
    expect(await specific(stopTool)).toEqual({})
  })
})

describe('fix placeholders', () => {
  it('leaves a placeholder as written when there is nothing to fill it with', () => {
    expect(fillFixPlaceholders('run {command} on {path}', { tool_name: 'Grep' })).toBe(
      'run {command} on {path}'
    )
  })

  it('shortens a very long command', () => {
    const command = `python train.py ${'x'.repeat(900)}`
    const filled = fillFixPlaceholders('-- {command}', {
      tool_name: 'Bash',
      tool_input: { command }
    })
    expect(filled.length).toBeLessThan(420)
    expect(filled.endsWith('…')).toBe(true)
  })
})
