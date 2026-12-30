import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LONG_CHAT_COMPACT_FOCUS } from '../../../shared/agent-session-auto-compact'
import { readRecord, readString } from '../hook-types'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from '../agent-hook-harness.test-fixture'

// P1-E's real `aster research state brief --json` output through P1-F's PreCompact and
// SessionStart handlers: the path and IDs the summary instructions name must be the real ones.
const HARNESS_CLI = join(__dirname, '..', '..', '..', 'research-harness', 'cli.mjs')

function harnessCli(project: string, args: string[]): string {
  return execFileSync(process.execPath, [HARNESS_CLI, ...args], {
    cwd: project,
    encoding: 'utf8',
    env: { ...process.env, ORCA_AGENT_SESSION_ID: '', ORCA_PANE_KEY: '', CLAUDECODE: '' }
  })
}

let harness: HookHarness
let project: string

beforeEach(() => {
  harness = createHookHarness()
  project = realpathSync(mkdtempSync(join(tmpdir(), 'aster-brief-contract-')))
  harnessCli(project, ['init'])
  harnessCli(project, ['experiment', '--name', 'LoRA rank'])
  harness.asterResult = (args) => ({
    code: 0,
    stdout: harnessCli(project, args.slice(1))
  })
})

afterEach(() => {
  harness.dispose()
  rmSync(project, { recursive: true, force: true })
})

describe('state brief output through the compaction handlers', () => {
  it('names the absolute brief path and the Experiment slug in the PreCompact instructions', async () => {
    const result = await harness.run(
      capturedInput('PreCompact', undefined, { cwd: project, transcript_path: '' })
    )
    const briefPath = readString(
      readRecord(
        JSON.parse(harnessCli(project, ['state', 'brief', '--json', '--session', 'unknown']))
      )?.path
    )
    expect(briefPath?.startsWith(project)).toBe(true)
    expect(result.stdout).toContain(`where the research state brief lives: ${briefPath}`)
    // The brief names an Experiment by its slug.
    expect(result.stdout).toContain('IDs in the current state: lora-rank')
  })

  it("still adds the brief when Aster's long-chat summary sent its own focus", async () => {
    // `/compact <focus>` reaches PreCompact as a manual compaction with the focus as its words.
    const result = await harness.run(
      capturedInput('PreCompact', undefined, {
        cwd: project,
        transcript_path: '',
        trigger: 'manual',
        custom_instructions: LONG_CHAT_COMPACT_FOCUS
      })
    )
    expect(result.stdout).toContain('Aster summary rules')
    expect(result.stdout).toContain('where the research state brief lives:')
    expect(result.stdout).toContain('IDs in the current state: lora-rank')
  })

  it('injects the Markdown brief on compact', async () => {
    const out = await harness.run(
      capturedInput('SessionStart', undefined, { cwd: project, source: 'compact' })
    )
    expect(out.stdout).toContain('was just summarized')
    expect(out.stdout).toContain('LoRA rank')
  })

  it('carries reviewed memory through the brief, then adds only what was not shown', async () => {
    harnessCli(project, [
      'memory',
      'propose',
      '--type',
      'lesson',
      '--summary',
      'Warmup of 500 steps stabilizes bf16 training at a high learning rate'
    ])
    harness.files.set(join(project, '.aster', 'project.json'), { mtimeMs: 1, size: 1 })
    harness.dirs.add(join(project, '.aster', 'memory', 'records'))
    const compact = await harness.run(
      capturedInput('SessionStart', undefined, { cwd: project, source: 'compact' })
    )
    expect(compact.stdout).toContain('## Memory')
    expect(compact.stdout).toContain('Warmup of 500 steps stabilizes bf16 training')
    const prompt = 'does bf16 training need warmup at a high learning rate for r16?'
    const shown = await harness.run(
      capturedInput('UserPromptSubmit', undefined, { cwd: project, prompt })
    )
    expect(shown.stdout).not.toContain('mem-1')
    harnessCli(project, [
      'memory',
      'propose',
      '--type',
      'dead-end',
      '--summary',
      'Gradient clipping at 5.0 did not stop bf16 training divergence at high learning rate'
    ])
    const surfaced = await harness.run(
      capturedInput('UserPromptSubmit', undefined, {
        cwd: project,
        prompt: 'bf16 training divergence at a high learning rate: would gradient clipping help?'
      })
    )
    expect(surfaced.stdout).toContain('(mem-2)')
    expect(surfaced.stdout).not.toContain('(mem-1)')
  })
})
