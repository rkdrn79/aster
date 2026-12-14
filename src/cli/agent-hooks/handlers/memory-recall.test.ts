import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from '../agent-hook-harness.test-fixture'
import { readRecord } from '../hook-types'
import { memoryIdsInBrief } from './memory-recall'

let harness: HookHarness
const PROJECT = '/work/project'

beforeEach(() => {
  harness = createHookHarness()
  harness.files.set(`${PROJECT}/.aster/project.json`, { mtimeMs: 1, size: 1 })
  harness.dirs.add(`${PROJECT}/.aster/memory/records`)
})

afterEach(() => {
  harness.dispose()
})

const BRIEF = `# Aster state brief

## Memory
Reviewed by the person.
- decision · pinned · project: Use seeds 0-2 for every LoRA comparison (mem-1)
- lesson · project: Warmup of 500 steps stabilizes bf16 training (mem-2)
- Omitted for space (1): mem-9 lesson.

## Next step
Check mem-77 later.
`

function additionalContext(stdout: string): string {
  return String(
    readRecord(readRecord(JSON.parse(stdout))?.hookSpecificOutput)?.additionalContext ?? ''
  )
}

const prompt = (text: string) =>
  capturedInput('UserPromptSubmit', undefined, { cwd: PROJECT, prompt: text })

function recallAnswer(items: { id: string; type?: string; summary: string }[]) {
  harness.asterResult = (args) =>
    args[2] === 'recall'
      ? {
          code: 0,
          stdout: JSON.stringify({ ok: true, items: items.map((i) => ({ type: 'lesson', ...i })) })
        }
      : { code: 0, stdout: BRIEF }
}

describe('memory ids in a brief', () => {
  it('reads only the Memory section', () => {
    expect(memoryIdsInBrief(BRIEF)).toEqual(['mem-1', 'mem-2', 'mem-9'])
    expect(memoryIdsInBrief('# brief\n\n## Memory\n- lesson: x (mem-4)')).toEqual(['mem-4'])
    expect(memoryIdsInBrief('no memory here')).toEqual([])
  })
})

describe('memory recall hook', () => {
  it('adds one line for a strong match, once per session', async () => {
    recallAnswer([{ id: 'mem-3', summary: 'bf16 needs grad clipping on r16' }])
    const first = await harness.run(prompt('why does bf16 training on r16 need grad clipping?'))
    expect(additionalContext(first.stdout)).toContain('bf16 needs grad clipping on r16 (mem-3)')
    const call = harness.asterCalls[0]
    expect(call.slice(0, 5)).toEqual(['research', 'memory', 'recall', '--strong', '--limit=2'])
    expect(call).toContain('--query=why does bf16 training on r16 need grad clipping?')
    const again = await harness.run(prompt('and does bf16 on r16 still need grad clipping at r32?'))
    expect(again.stdout).toBe('{}\n')
    expect(harness.asterCalls[1]).toContain('--exclude=mem-3')
  })

  it('does not repeat what the brief showed after a compaction or resume', async () => {
    recallAnswer([{ id: 'mem-2', summary: 'Warmup of 500 steps stabilizes bf16 training' }])
    const start = await harness.run(
      capturedInput('SessionStart', undefined, { cwd: PROJECT, source: 'compact' })
    )
    expect(additionalContext(start.stdout)).toContain('## Memory')
    const out = await harness.run(prompt('does the bf16 warmup of 500 steps matter here?'))
    expect(out.stdout).toBe('{}\n')
    const call = harness.asterCalls.at(-1) ?? []
    expect(call).toEqual(
      expect.arrayContaining(['--exclude=mem-1', '--exclude=mem-2', '--exclude=mem-9'])
    )
  })

  it('forgets what was shown when the context is cleared', async () => {
    recallAnswer([{ id: 'mem-3', summary: 'bf16 needs grad clipping on r16' }])
    await harness.run(prompt('why does bf16 training on r16 need grad clipping?'))
    await harness.run(capturedInput('SessionStart', undefined, { cwd: PROJECT, source: 'clear' }))
    const out = await harness.run(prompt('why does bf16 training on r16 need grad clipping?'))
    expect(additionalContext(out.stdout)).toContain('(mem-3)')
  })

  it('starts no process without a project memory folder or for a short message', async () => {
    recallAnswer([{ id: 'mem-3', summary: 'bf16 needs grad clipping on r16' }])
    harness.dirs.clear()
    await harness.run(prompt('why does bf16 training on r16 need grad clipping?'))
    harness.dirs.add(`${PROJECT}/.aster/memory/records`)
    await harness.run(prompt('ok thanks'))
    await harness.run(
      capturedInput('UserPromptSubmit', undefined, {
        cwd: '/elsewhere',
        prompt: 'why does bf16 training need clipping'
      })
    )
    expect(harness.asterCalls).toEqual([])
  })

  it('stays quiet when recall fails or finds nothing', async () => {
    harness.asterResult = () => ({ code: 1, stdout: 'Unknown command: research memory recall' })
    expect(
      (await harness.run(prompt('why does bf16 training on r16 need grad clipping?'))).stdout
    ).toBe('{}\n')
    recallAnswer([])
    expect(
      (await harness.run(prompt('why does bf16 training on r16 need grad clipping?'))).stdout
    ).toBe('{}\n')
  })
})
