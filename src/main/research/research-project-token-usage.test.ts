import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ResearchProjectRoot } from './research-project-files'
import { readResearchProjectTokenUsage } from './research-project-token-usage'
import { encodeClaudeProjectPath } from '../ai-vault/claude-project-dir-encoding'
import { assistantLine, at, sampleSessionLines, T0 } from './research-token-transcript.test-fixture'

const CLI = join(import.meta.dirname, '..', '..', 'research-harness', 'cli.mjs')

let parent: string
let project: string
let projectsDir: string
let root: ResearchProjectRoot

/** Records a Run the way an agent in session `sessionId` launches one, then sets its start time. */
async function launchRun(run: string, sessionId: string, startedMinutes: number): Promise<void> {
  execFileSync(
    process.execPath,
    [
      CLI,
      'run',
      'exec',
      '--experiment',
      'lora-r16',
      '--id',
      run,
      '--project',
      project,
      '--',
      process.execPath,
      '-e',
      ''
    ],
    {
      cwd: project,
      stdio: 'pipe',
      env: { ...process.env, CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: sessionId }
    }
  )
  const manifest = join(project, '.aster', 'experiments', 'lora-r16', 'runs', run, 'run.json')
  const value = JSON.parse(await readFile(manifest, 'utf8'))
  value.launch.startedAt = at(startedMinutes)
  await writeFile(manifest, JSON.stringify(value))
}

beforeAll(async () => {
  parent = await realpath(await mkdtemp(join(tmpdir(), 'aster-token-usage-')))
  project = join(parent, 'my_project')
  projectsDir = join(parent, 'claude-projects')
  await mkdir(project)
  execFileSync(process.execPath, [CLI, 'init', '--project', project], { stdio: 'pipe' })
  execFileSync(process.execPath, [CLI, 'experiment', '--name', 'LoRA r16', '--project', project], {
    stdio: 'pipe'
  })
  // session-a launches seed-1 at minute 0 and seed-2 at two hours.
  await launchRun('seed-1', 'session-a', 0)
  await launchRun('seed-2', 'session-a', 120)

  const transcripts = join(projectsDir, encodeClaudeProjectPath(project))
  expect(transcripts.endsWith('-my-project')).toBe(true)
  await mkdir(transcripts, { recursive: true })
  await writeFile(
    join(transcripts, 'session-a.jsonl'),
    `${[
      ...sampleSessionLines('session-a'),
      assistantLine({ id: 'late', minutes: 130, usage: { cacheRead: 1000, output: 5 } })
    ].join('\n')}\n`
  )
  await writeFile(
    join(transcripts, 'session-z.jsonl'),
    `${assistantLine({ id: 'z1', sessionId: 'session-z', minutes: 5, usage: { cacheRead: 50 } })}\n`
  )
  root = { path: project, authorize: (path) => realpath(path).catch(() => path) }
}, 60_000)

afterAll(async () => {
  await rm(parent, { recursive: true, force: true })
})

function read(params: { since?: string } = {}) {
  return readResearchProjectTokenUsage(root, params, {
    projectsDirs: [projectsDir],
    cacheRoot: join(parent, 'cache'),
    now: T0 + 3 * 3_600_000
  })
}

describe('readResearchProjectTokenUsage', () => {
  it('ties sessions to the Runs they launched, split at each Run’s start', async () => {
    const result = await read()
    expect(result.catalog).toBe('present')
    if (result.usage.status !== 'present') {
      throw new Error('expected usage')
    }
    const usage = result.usage.value
    expect(usage.complete).toBe(true)
    expect(usage.files).toBe(2)
    expect(usage.totals.calls).toBe(10)
    expect(usage.totals.sessions).toBe(2)
    expect(usage.totals.compactions).toBe(1)
    expect(usage.totals.polls).toBe(2)
    expect(usage.runs.map((run) => [run.run, run.calls, run.cacheRead])).toEqual([
      ['seed-1', 8, 110_500],
      ['seed-2', 1, 1000]
    ])
    expect(usage.experiments).toEqual([
      expect.objectContaining({
        slug: 'lora-r16',
        name: 'LoRA r16',
        runs: 2,
        sessions: 1,
        calls: 9
      })
    ])
    expect(usage.unattributed).toEqual(
      expect.objectContaining({ sessions: 1, calls: 1, cacheRead: 50 })
    )
    expect(usage.sessions[0]).toEqual(
      expect.objectContaining({
        id: 'session-a',
        prompt: 'Train the baseline and report val loss',
        model: 'claude-opus-4-5',
        compactions: 1,
        run: 'lora-r16/seed-2'
      })
    )
    expect(usage.steps.find((step) => step.kind === 'job-wait')).toEqual({
      kind: 'job-wait',
      calls: 1,
      cacheRead: 20_500
    })
    expect(usage.rereads).toEqual(
      expect.objectContaining({ files: 1, reads: 3, chars: 3000, readChars: 3000 })
    )
    expect(usage.days).toHaveLength(14)
    expect(usage.days.at(-1)).toEqual(expect.objectContaining({ day: '2026-11-30', calls: 10 }))
  })

  it('narrows everything but the daily series to the window', async () => {
    const result = await read({ since: '1h' })
    if (result.usage.status !== 'present') {
      throw new Error('expected usage')
    }
    const usage = result.usage.value
    expect(usage.since).toBe(new Date(T0 + 2 * 3_600_000).toISOString())
    expect(usage.totals.calls).toBe(1)
    expect(usage.runs.map((run) => run.run)).toEqual(['seed-2'])
    expect(usage.unattributed.calls).toBe(0)
    expect(usage.days.at(-1)?.calls).toBe(10)
  })

  it('reports absent when no session ran in the project folder', async () => {
    const result = await readResearchProjectTokenUsage(
      root,
      {},
      { projectsDirs: [join(parent, 'nowhere')], cacheRoot: join(parent, 'cache') }
    )
    expect(result.usage).toEqual({ status: 'absent' })
  })

  it('refuses a since it cannot read', async () => {
    await expect(read({ since: 'yesterday' })).rejects.toThrow(/Invalid since/)
  })
})
