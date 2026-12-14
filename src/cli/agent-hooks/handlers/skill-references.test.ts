import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { withAsterContext } from '../../../shared/aster-context-block'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from '../agent-hook-harness.test-fixture'
import { readRecord } from '../hook-types'
import { ROUTING_LOG_FILE } from './skill-references'

let harness: HookHarness

beforeEach(() => {
  harness = createHookHarness()
})

afterEach(() => {
  harness.dispose()
})

async function context(
  input: Record<string, unknown>,
  env?: Record<string, string>
): Promise<string> {
  const { stdout } = await harness.run(input, env)
  const specific = readRecord(readRecord(JSON.parse(stdout))?.hookSpecificOutput)
  return String(specific?.additionalContext ?? '')
}

const prompt = (text: string, extra: Record<string, unknown> = {}) =>
  capturedInput('UserPromptSubmit', undefined, { prompt: text, ...extra })

const bash = (command: string, id = 'toolu_b') =>
  capturedInput('PostToolUse', 'Bash', {
    tool_use_id: id,
    tool_input: { command, description: 'x' },
    tool_response: { stdout: 'ok', stderr: '', interrupted: false, isImage: false }
  })

const edit = (filePath: string) =>
  capturedInput('PostToolUse', 'Edit', {
    tool_input: { file_path: filePath, old_string: 'a', new_string: 'b' },
    tool_response: { filePath }
  })

function routingLog(): Record<string, unknown>[] {
  const entry = [...harness.written.entries()].find(([path]) => path.endsWith(ROUTING_LOG_FILE))
  return (entry?.[1] ?? '')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

describe('skill reference injection', () => {
  it('delivers the reference body for a Korean request and logs no prompt text', async () => {
    const text = await context(prompt('인트로 다시 써줘'))
    expect(text).toContain('Aster skill reference aster-writing/intro')
    expect(text).toContain('INTRO-PLACEHOLDER-BODY')
    expect(text).not.toContain('summary:')
    const log = routingLog()
    expect(log[0]).toMatchObject({ stage: 'keyword', ref: 'aster-writing#intro', action: 'body' })
    expect(JSON.stringify(log)).not.toContain('인트로')
  })

  it('stands down for small talk and short factual questions', async () => {
    expect(await context(prompt('thanks!'))).toBe('')
    expect(await context(prompt('고마워 ㅎㅎ'))).toBe('')
    expect(await context(prompt('what time is it?'))).toBe('')
    expect(routingLog().map((line) => line.reason_code)).toEqual([
      'small_talk',
      'small_talk',
      'short_question'
    ])
  })

  it('delivers on an edit of the intro section once per compaction epoch', async () => {
    const file = '/work/project/paper/sections/01-intro.tex'
    expect(await context(edit(file))).toContain('INTRO-PLACEHOLDER-BODY')
    expect(await context(edit(file))).toBe('')
    await harness.run(capturedInput('SessionStart', undefined, { source: 'clear' }))
    expect(await context(edit(file))).toContain('INTRO-PLACEHOLDER-BODY')
  })

  it('prefers the --kind reference over the skill-wide command trigger', async () => {
    const text = await context(bash('aster research figures plot new --kind curves --name loss'))
    expect(text).toContain('CURVES-PLACEHOLDER-BODY')
    expect(text).not.toContain('Aster skill that may apply: aster-figures.')
    const refs = await context(bash('aster research figures refs --kind diagram/pipeline', 't9'))
    expect(refs).toContain('PIPELINE-PLACEHOLDER-BODY')
  })

  it('reads `node "$(aster research harness-path)" ...` as a harness command', async () => {
    const text = await context(
      bash('node "$(aster research harness-path)" figures plot new --kind curves --name loss')
    )
    expect(text).toContain('CURVES-PLACEHOLDER-BODY')
  })

  it('delivers failed-run triage when a run log is read', async () => {
    const read = capturedInput('PostToolUse', 'Read', {
      tool_input: { file_path: '/work/project/.aster/experiments/e1/runs/r1/train.log' }
    })
    expect(await context(read)).toContain('TRIAGE-PLACEHOLDER-BODY')
    expect(await context(bash('tail -n 40 .aster/experiments/e2/runs/r2/train.log', 't2'))).toBe('')
  })

  it('re-injects the latest body after compaction, with pointers to the rest', async () => {
    await context(prompt('관련연구 섹션 정리해줘'))
    harness.clock.now += 60_000
    await context(prompt('the introduction needs a sharper gap'))
    const after = await context(capturedInput('SessionStart', undefined, { source: 'compact' }))
    expect(after).toContain('INTRO-PLACEHOLDER-BODY')
    expect(after).toContain('before the conversation was summarized')
    expect(after).toContain('aster-writing/related-work')
    expect(after).not.toContain('RELATED-PLACEHOLDER-BODY')
    expect(await context(prompt('intro again please, tighter'))).toBe('')
  })

  it('names pointers by absolute path when the skill is installed, else by the CLI', async () => {
    const env = { HOME: '/home/u' }
    harness.files.set('/home/u/.claude/skills/aster-figures/SKILL.md', { mtimeMs: 1, size: 9 })
    const text = await context(prompt('make the plot cleaner'), env)
    expect(text).toContain('Aster skill that may apply: aster-figures.')
    expect(text).toContain('/home/u/.claude/skills/aster-figures/SKILL.md')
    const other = await context(
      prompt('fix the pipeline diagram arrows', { session_id: 'other' }),
      { HOME: '/nowhere' }
    )
    expect(other).toContain('PIPELINE-PLACEHOLDER-BODY')
    expect(other).toContain('`aster skills get aster-figures --reference pipeline`')
  })

  it('never routes on aster-context blocks, which only re-rank', async () => {
    const onlyPanels = withAsterContext('Tighten this', {
      label: 'open panels',
      body: 'viewing: figure "loss-curve" (figures panel), intro section'
    })
    expect(await context(prompt(onlyPanels))).toBe('')
    expect(await context(prompt('configure the subplotting library'))).toBe('')
  })

  it('holds a turn to two bodies and the rest to pointers', async () => {
    await context(prompt('fix the run: cuda error and the intro and the pipeline figure'))
    const second = await context(edit('/work/project/paper/sections/02-related.tex'))
    expect(second).toContain('RELATED-PLACEHOLDER-BODY')
    const third = await context(bash('aster research figures kit examples pipeline', 't3'))
    expect(third).not.toContain('PIPELINE-PLACEHOLDER-BODY')
    expect(third).toContain('aster-figures/pipeline')
  })

  it('maps Codex shell calls and re-delivers on each turn', async () => {
    const codex = { ASTER_AGENT_HOOK_AGENT: 'codex', HOME: '/home/u' }
    harness.files.set('/home/u/.agents/skills/aster-writing/references/intro.md', {
      mtimeMs: 1,
      size: 9
    })
    const shell = capturedInput('PostToolUse', 'Bash', {
      tool_name: 'shell',
      tool_input: { command: ['bash', '-lc', 'cat paper/sections/intro.tex'] },
      cwd: '/work/project'
    })
    expect(await context(shell, codex)).toContain(
      '/home/u/.agents/skills/aster-writing/references/intro.md'
    )
    expect(await context(shell, codex)).toBe('')
    await context(prompt('ok next part', {}), codex)
    expect(await context(shell, codex)).toContain('INTRO-PLACEHOLDER-BODY')
  })

  it('routes an edit inside main.tex by the section heading above it', async () => {
    const file = '/work/project/paper/main.tex'
    harness.texts.set(
      file,
      '\\section{Introduction}\nOld text.\n\\section{Related Work}\nPrior methods differ here.\n'
    )
    const related = await context(
      capturedInput('PostToolUse', 'Edit', {
        tool_input: { file_path: file, old_string: 'x', new_string: 'Prior methods differ here.' },
        tool_response: { filePath: file }
      })
    )
    expect(related).toContain('RELATED-PLACEHOLDER-BODY')
    const heading = await context(
      capturedInput('PostToolUse', 'Edit', {
        tool_name: 'MultiEdit',
        tool_input: {
          file_path: file,
          edits: [{ old_string: 'a', new_string: '\\section{Introduction}\nNew gap.' }]
        },
        tool_response: { filePath: file }
      })
    )
    expect(heading).toContain('INTRO-PLACEHOLDER-BODY')
  })
})
