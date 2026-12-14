import { execFile } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveBundledResearchHarnessCli } from '../bundled-research-harness'
import type { HandlerContext } from '../dispatch'
import { RuntimeClient, RuntimeClientError } from '../runtime-client'
import {
  RESEARCH_LOG_HANDLERS,
  buildLogSearchArguments,
  buildLogShowArguments
} from './research-log'

const execFileAsync = promisify(execFile)
const roots: string[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

function flagsOf(entries: Record<string, string>): Map<string, string | boolean> {
  return new Map(Object.entries(entries))
}

/** A project with one failed Run and a 40-line log, made by the harness itself. */
async function projectWithLog(): Promise<string> {
  const project = await realpath(await mkdtemp(join(tmpdir(), 'aster-research-log-')))
  roots.push(project)
  const harness = resolveBundledResearchHarnessCli()
  if (!harness) {
    throw new Error('the research harness is not bundled in this checkout')
  }
  const run = (args: string[]) =>
    execFileAsync(process.execPath, [harness, ...args], { cwd: project })
  await run(['experiment', '--name', 'lora'])
  await run(['new-run', '--experiment', 'lora', '--name', 'seed-1', '--id', 'seed-1'])
  await run(['run', 'finish', '--run', 'lora/seed-1', '--status', 'failed', '--exit-code', '1'])
  const lines = Array.from({ length: 40 }, (_, index) =>
    index === 29 ? 'RuntimeError: CUDA out of memory' : `step ${index + 1}`
  )
  await writeFile(
    join(project, '.aster', 'experiments', 'lora', 'runs', 'seed-1', 'train.log'),
    `${lines.join('\n')}\n`
  )
  return project
}

function capture() {
  const chunks: string[] = []
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
    chunks.push(String(chunk))
    return true
  })
  return () => chunks.join('')
}

function context(project: string, flags: Record<string, string>, json = false): HandlerContext {
  return {
    flags: flagsOf(flags),
    client: new RuntimeClient(join(tmpdir(), 'aster-research-log-unused'), 1000, null, null),
    cwd: project,
    json
  }
}

describe('research log handlers', () => {
  it('turn flags into harness arguments and leave value checks to the harness', () => {
    expect(
      buildLogShowArguments(
        flagsOf({ run: 'a/b', project: '/p', tail: '5', grep: 'x|y', context: '3' })
      )
    ).toEqual([
      'log',
      'show',
      '--run',
      'a/b',
      '--project',
      '/p',
      '--tail',
      '5',
      '--grep',
      'x|y',
      '--context',
      '3'
    ])
    expect(buildLogShowArguments(flagsOf({ run: 'a/b' }))).toEqual(['log', 'show', '--run', 'a/b'])
    expect(buildLogSearchArguments(flagsOf({ query: '-inf', run: 'a/b', limit: '2' }))).toEqual([
      'log',
      'search',
      '--run',
      'a/b',
      '--limit',
      '2',
      '-inf'
    ])
    expect(() => buildLogShowArguments(flagsOf({}))).toThrow(RuntimeClientError)
    expect(() => buildLogShowArguments(flagsOf({ run: 'a/b', tail: '0' }))).toThrow(
      /positive integer/u
    )
  })

  it('print excerpts of a Run log as text', async () => {
    const project = await projectWithLog()
    const output = capture()
    await RESEARCH_LOG_HANDLERS['research log show'](
      context(project, { run: 'lora/seed-1', grep: 'out of memory', context: '1' })
    )
    expect(output()).toBe(
      [
        'lora/seed-1 train.log: 1 line match /out of memory/',
        '29- step 29',
        '30: RuntimeError: CUDA out of memory',
        '31- step 31',
        ''
      ].join('\n')
    )
  })

  it('search the project and print JSON under {ok, result}', async () => {
    const project = await projectWithLog()
    const output = capture()
    await RESEARCH_LOG_HANDLERS['research log search'](context(project, { query: 'cuda' }, true))
    const body = JSON.parse(output())
    expect(body.ok).toBe(true)
    expect(body.result.matches).toBe(1)
    expect(body.result.results[0].ref).toBe('lora/seed-1')
    expect(
      body.result.results[0].blocks[0].lines.find((line: { match: boolean }) => line.match).n
    ).toBe(30)
  })

  it('turn a harness failure into a CLI error with the harness code', async () => {
    const project = await projectWithLog()
    await expect(
      RESEARCH_LOG_HANDLERS['research log show'](context(project, { run: 'lora/none' }, true))
    ).rejects.toMatchObject({ code: 'run_not_found' })
    await expect(
      RESEARCH_LOG_HANDLERS['research log show'](context(project, { run: 'lora/none' }))
    ).rejects.toThrow(/Run not found/u)
  })
})
