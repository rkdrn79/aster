import { describe, expect, it } from 'vitest'
import { addTokenBucket, emptyTokenBucket } from './research-token-bucket'
import { classifyShellCommand, classifyToolUse } from './research-token-steps'
import { consumeTranscriptLine } from './research-token-transcript'
import { createTranscriptState, type TranscriptState } from './research-token-transcript-state'
import {
  assistantLine,
  sampleSessionLines,
  toolResultLine
} from './research-token-transcript.test-fixture'

function read(
  lines: string[],
  state = createTranscriptState({ sessionId: null, subagent: false })
) {
  const claimed = new Set<string>()
  for (const line of lines) {
    consumeTranscriptLine(state, line, (key) => {
      claimed.add(key)
      return true
    })
  }
  return { state, claimed }
}

function total(state: TranscriptState) {
  const sum = emptyTokenBucket()
  for (const bucket of Object.values(state.hours)) {
    addTokenBucket(sum, bucket)
  }
  return sum
}

function step(state: TranscriptState, index: number): [number, number] {
  const sum = total(state)
  return [sum.steps[index * 2], sum.steps[index * 2 + 1]]
}

describe('classifyShellCommand', () => {
  it.each([
    ['cd /p && sleep 300; squeue -u me', 'job-wait'],
    ['sleep 600 && tail -n 40 logs/train.log', 'job-wait'],
    ['tail -n 50 runs/x/train.log', 'job-wait'],
    ['tail -f out.txt', 'job-wait'],
    ['CUDA_VISIBLE_DEVICES=0 timeout 30 nvidia-smi', 'job-wait'],
    ['grep -c epoch slurm-1234.out', 'job-wait'],
    ['aster research status --run lora/seed-1', 'job-wait'],
    ['tail -n 50 src/model.py', 'file-read'],
    ["sed -n '1,80p' src/a.ts", 'file-read'],
    ['cd /p && cat README.md', 'file-read'],
    ['grep -rn forward src', 'search'],
    ['git status --short', 'search'],
    ['find . -name "*.py"', 'search'],
    ['sed -i s/a/b/ config.yaml', 'edit'],
    ["cat > notes.md <<'EOF'", 'edit'],
    ['python train.py --lr 3e-4', 'command'],
    ['git commit -m wip', 'command']
  ])('%s → %s', (command, kind) => {
    expect(classifyShellCommand(command)).toBe(kind)
  })

  it('names tool calls by what they do', () => {
    expect(classifyToolUse('Read', { file_path: '/p/a.py' })).toBe('file-read')
    expect(classifyToolUse('Grep', {})).toBe('search')
    expect(classifyToolUse('MultiEdit', {})).toBe('edit')
    expect(classifyToolUse('Task', {})).toBe('subagent')
    expect(classifyToolUse('BashOutput', {})).toBe('job-wait')
    expect(classifyToolUse('TodoWrite', {})).toBe('other')
  })
})

describe('consumeTranscriptLine', () => {
  it('counts a streamed message once, keeping its fullest usage', () => {
    const { state } = read(sampleSessionLines())
    const sum = total(state)
    expect(sum.calls).toBe(8)
    // m2 streamed output 10 then 60: only 60 counts.
    expect(sum.output).toBe(100 + 60 + 40 * 4 + 30 + 20)
    expect(sum.cacheRead).toBe(20_000 + 20_500 + 21_000 + 22_000 + 23_000 + 4000)
    expect(sum.cacheWrite).toBe(20_000 + 500 + 300 + 4000)
    expect(sum.maxContext).toBe(5 + 23_000)
    expect(state.sessionId).toBe('session-a')
    expect(state.prompt).toBe('Train the baseline and report val loss')
    expect(state.models).toEqual({ 'claude-opus-4-5': 8 })
  })

  it('charges each call to the step before it', () => {
    const { state } = read(sampleSessionLines())
    // RESEARCH_TOKEN_STEP_KINDS order: job-wait, file-read, search, edit, command, subagent, user-message, other
    expect(step(state, 0)).toEqual([1, 20_500])
    expect(step(state, 1)).toEqual([3, 21_000 + 22_000 + 23_000])
    expect(step(state, 4)).toEqual([1, 20_000])
    // The first call answers the prompt; m8 answers "thanks".
    expect(step(state, 6)).toEqual([2, 4000])
    // The call right after the compaction: the squeue result before it is spent.
    expect(step(state, 7)).toEqual([1, 0])
    // m3 follows the poll at minute 8, six minutes after m2: its cache write came after the idle gap.
    expect(total(state).idleWrite).toBe(300)
  })

  it('counts polls, compactions and re-read files', () => {
    const { state, claimed } = read(sampleSessionLines())
    const sum = total(state)
    expect(sum.polls).toBe(2)
    expect(sum.compactions).toBe(1)
    expect(state.reads['/p/train.py']).toEqual([3, 3000])
    expect(state.readChars).toBe(3000)
    expect(claimed.has('compact:session-a-c1')).toBe(true)
  })

  it('marks a subagent transcript’s calls as subagent calls', () => {
    const state = createTranscriptState({ sessionId: 'session-a', subagent: true })
    read(
      [
        assistantLine({ id: 's1', minutes: 0, sidechain: true, usage: { cacheRead: 9000 } }),
        assistantLine({ id: 's2', minutes: 1, sidechain: true, usage: { cacheRead: 9500 } })
      ],
      state
    )
    const sum = total(state)
    expect(sum.subagentCalls).toBe(2)
    expect(sum.subagentCacheRead).toBe(18_500)
    expect(state.models).toEqual({})
  })

  it('skips messages another transcript already counted, and their polls', () => {
    const state = createTranscriptState({ sessionId: null, subagent: false })
    const lines = [
      assistantLine({
        id: 'copied',
        minutes: 0,
        usage: { cacheRead: 5000 },
        tool: { id: 'tc', name: 'Bash', input: { command: 'sleep 60' } }
      }),
      toolResultLine({ toolUseId: 'tc', minutes: 1, content: '' }),
      assistantLine({ id: 'own', minutes: 2, usage: { cacheRead: 6000 } })
    ]
    for (const line of lines) {
      consumeTranscriptLine(state, line, (key) => key !== 'copied')
    }
    const sum = total(state)
    expect(sum.calls).toBe(1)
    expect(sum.cacheRead).toBe(6000)
    expect(sum.polls).toBe(0)
    // The copied poll still explains the call after it.
    expect(sum.steps[1]).toBe(6000)
  })

  it('ignores malformed lines and records it does not use', () => {
    const { state } = read([
      '{not json',
      JSON.stringify({ type: 'progress', data: { message: { type: 'assistant' } } }),
      JSON.stringify({ type: 'file-history-snapshot', snapshot: {} })
    ])
    expect(Object.keys(state.hours)).toEqual([])
  })
})
