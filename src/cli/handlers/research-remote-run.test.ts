import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchGpuAgentStatus } from '../../shared/research/research-gpu-agent-status'
import type { ResearchPlacementServer } from '../../shared/research/research-remote-run'
import {
  researchRemoteRunCancelSchema,
  researchRemoteRunRequestSchema
} from '../../shared/research/research-remote-run'
import { normalizeCommandPositionals, parseArgs, specPaths, validateCommandAndFlags } from '../args'
import { HANDLER_COMMAND_KEYS } from '../dispatch'
import type { CommandHandler } from '../dispatch'
import { formatCommandHelp } from '../help'
import { RuntimeClient, RuntimeClientError } from '../runtime-client'
import { COMMAND_SPECS } from '../specs'
import { RESEARCH_GPU_HANDLERS, formatAllServers } from './research-gpu'
import { RESEARCH_REMOTE_RUN_HANDLERS } from './research-remote-run'
import { RESEARCH_RUN_HANDLERS } from './research-runs'

let stdout = ''
const priorExitCode = process.exitCode
const roots: string[] = []

beforeEach(() => {
  stdout = ''
  process.exitCode = undefined
  vi.spyOn(console, 'log').mockImplementation((line: string) => {
    stdout += `${line}\n`
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  process.exitCode = priorExitCode
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

function run(
  handlers: Record<string, CommandHandler>,
  argv: string[],
  call: (method: string, params: unknown, options: unknown) => unknown
) {
  const parsed = normalizeCommandPositionals(
    COMMAND_SPECS,
    parseArgs(argv, COMMAND_SPECS.flatMap(specPaths), COMMAND_SPECS)
  )
  validateCommandAndFlags(COMMAND_SPECS, parsed)
  const client = new RuntimeClient('/tmp/aster-remote-cli-unused', 1000, null, null)
  const calls: { method: string; params: unknown; options: unknown }[] = []
  vi.spyOn(client, 'call').mockImplementation(async (method, params, options) => {
    calls.push({ method, params, options })
    const answer = call(method, params, options)
    if (answer instanceof Error) {
      throw answer
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handlers read only `result`; the generic call() cannot be typed per method here.
    return { id: 'r1', ok: true, result: answer, _meta: { runtimeId: 'rt' } } as never
  })
  const key = parsed.commandPath.join(' ')
  const promise = handlers[key]({
    flags: parsed.flags,
    client,
    cwd: '/work',
    json: parsed.flags.has('json')
  })
  return { promise, calls }
}

function requestFile(body: unknown): string {
  const root = mkdtempSync(join(tmpdir(), 'aster-remote-cli-'))
  roots.push(root)
  const file = join(root, 'request.json')
  writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body))
  return file
}

describe('research remote-run, the harness’s way to the desktop', () => {
  it('is routed, is a real command, and stays out of the command list agents read', () => {
    expect(HANDLER_COMMAND_KEYS.has('research remote-run plan')).toBe(true)
    expect(HANDLER_COMMAND_KEYS.has('research remote-run launch')).toBe(true)
    expect(HANDLER_COMMAND_KEYS.has('research remote-run cancel')).toBe(true)
    const specs = COMMAND_SPECS.filter((spec) => spec.path[1] === 'remote-run')
    expect(specs).toHaveLength(3)
    expect(specs.every((spec) => spec.hidden === true)).toBe(true)
    expect(formatCommandHelp(specs[0])).toContain('--request-file <path>')
  })

  it('sends the request file’s JSON to the plan, with time to read several servers', async () => {
    const request = { server: 'Beta', project: '/srv/paper' }
    const { promise, calls } = run(
      RESEARCH_REMOTE_RUN_HANDLERS,
      ['research', 'remote-run', 'plan', '--request-file', requestFile(request), '--json'],
      () => ({ plan: null, refusals: ['x'] })
    )
    await promise
    expect(calls).toEqual([
      { method: 'researchRemote.plan', params: request, options: { timeoutMs: 600_000 } }
    ])
    expect(JSON.parse(stdout)).toMatchObject({ ok: true, result: { plan: null, refusals: ['x'] } })
  })

  it('launches the same way, and an old runtime is told to update rather than shown a method error', async () => {
    const file = requestFile({ server: 'Beta' })
    const { promise, calls } = run(
      RESEARCH_REMOTE_RUN_HANDLERS,
      ['research', 'remote-run', 'launch', '--request-file', file, '--json'],
      () => new RuntimeClientError('method_not_found', 'No such method')
    )
    await expect(promise).rejects.toThrow(/is older than Runs on another server/)
    expect(calls[0].method).toBe('researchRemote.launch')
  })

  it('sends a cancel the same way and prints the home orcad’s answer', async () => {
    const request = { project: '/srv/paper', experiment: 'lora', runId: 'run-1' }
    const answer = {
      run: 'lora/run-1',
      server: 'Beta',
      route: 'relay',
      state: 'cancelling',
      how: 'scancel'
    }
    const { promise, calls } = run(
      RESEARCH_REMOTE_RUN_HANDLERS,
      ['research', 'remote-run', 'cancel', '--request-file', requestFile(request), '--json'],
      () => answer
    )
    await promise
    expect(calls).toEqual([
      { method: 'researchRemote.cancel', params: request, options: { timeoutMs: 600_000 } }
    ])
    expect(JSON.parse(stdout)).toMatchObject({ ok: true, result: answer })
  })

  it('tells the person to update an older runtime that has no cancel yet', async () => {
    const { promise } = run(
      RESEARCH_REMOTE_RUN_HANDLERS,
      ['research', 'remote-run', 'cancel', '--request-file', requestFile({}), '--json'],
      () => new RuntimeClientError('method_not_found', 'No such method')
    )
    await expect(promise).rejects.toThrow(/is older than Runs on another server/)
  })

  it('passes the desktop’s refusal on as it is written', async () => {
    const { promise } = run(
      RESEARCH_REMOTE_RUN_HANDLERS,
      ['research', 'remote-run', 'plan', '--request-file', requestFile({}), '--json'],
      () =>
        new RuntimeClientError(
          'runtime_error',
          'Running on another server goes through your Aster desktop, and none is attached to this server now.'
        )
    )
    await expect(promise).rejects.toThrow(/none is attached to this server now/)
  })

  it('says so when the request file cannot be read', async () => {
    const { promise } = run(
      RESEARCH_REMOTE_RUN_HANDLERS,
      ['research', 'remote-run', 'plan', '--request-file', '/no/such/file', '--json'],
      () => ({})
    )
    await expect(promise).rejects.toThrow(/Could not read the request file \/no\/such\/file/)
  })

  it('writes cancel requests the home orcad accepts, and nothing more', () => {
    const request = { project: '/srv/paper', experiment: 'lora', runId: 'run-1' }
    expect(researchRemoteRunCancelSchema.safeParse(request).success).toBe(true)
    expect(researchRemoteRunCancelSchema.safeParse({ ...request, extra: 1 }).success).toBe(false)
  })

  it('writes requests the desktop will accept: the harness shape parses', () => {
    expect(
      researchRemoteRunRequestSchema.safeParse({
        server: 'beta',
        project: '/srv/paper',
        experiment: 'lora',
        name: 'seed 1',
        runId: 'run-20261214t100000000z-ab12cd34',
        argv: ['python', 'train.py'],
        cwd: 'sub',
        gpus: 2,
        timeLimit: '4:00:00',
        data: ['imagenet'],
        commit: 'a'.repeat(40),
        dirty: false,
        repoRoot: '/srv/paper',
        projectSubdir: '',
        execArgs: ['--metric-def', 'loss:minimize']
      }).success
    ).toBe(true)
  })
})

const server = (overrides: Partial<ResearchPlacementServer>): ResearchPlacementServer => ({
  name: 'Beta',
  targetId: 'ssh-beta',
  home: false,
  chosen: false,
  state: 'ok',
  message: null,
  slurm: false,
  gpusTotal: 8,
  gpusFree: 4,
  pendingJobs: null,
  pendingGpus: null,
  myNextStart: null,
  waitSeconds: null,
  budget: null,
  line: 'Beta 4/8 free',
  ...overrides
})

describe('gpu status --all', () => {
  it('lists every server on one line: free GPUs, queue, your next start, budget, where you are', () => {
    // Why a few seconds short of 3 h: the wait is read a moment after it is made.
    const soon = new Date(Date.now() + 3 * 3600 * 1000 - 5_000).toISOString()
    const text = formatAllServers({
      servers: [
        server({
          name: 'ALPHA',
          home: true,
          slurm: true,
          gpusFree: 0,
          pendingJobs: 14,
          pendingGpus: 31,
          myNextStart: soon,
          budget: { maxGpus: 8, usedGpus: 6, availableGpus: 2 },
          line: 'ALPHA 0/8 free'
        }),
        server({}),
        server({
          name: 'GAMMA',
          state: 'unreachable',
          message: 'Connection timed out',
          line: 'GAMMA not reachable'
        })
      ],
      note: null
    })
    expect(text.split('\n')).toEqual([
      'All servers:',
      '  ALPHA 0/8 free · 14 waiting (31 GPUs) · your next job starts in ~3 h · budget 6/8 used · you are here',
      '  Beta 4/8 free · no SLURM',
      '  GAMMA not reachable · Connection timed out'
    ])
  })

  it('says so when Aster has no servers', () => {
    expect(formatAllServers({ servers: [], note: null })).toBe(
      'No SSH servers are set up in Aster yet.'
    )
  })

  it('asks for the whole list with a long timeout, and prints it alongside the budgets', async () => {
    const status: ResearchGpuAgentStatus = {
      servers: [],
      note: null,
      all: { servers: [server({})], note: null }
    }
    const { promise, calls } = run(RESEARCH_GPU_HANDLERS, ['gpu', 'status', '--all'], () => status)
    await promise
    expect(calls).toEqual([
      {
        method: 'researchGpu.status',
        params: { server: undefined, all: true },
        options: { timeoutMs: 300_000 }
      }
    ])
    expect(stdout).toContain('All servers:')
    expect(stdout).toContain('Beta 4/8 free')
  })

  it('without --all asks exactly what it asked before', async () => {
    const { promise, calls } = run(
      RESEARCH_GPU_HANDLERS,
      ['gpu', 'status', '--server', 'alpha'],
      () => ({
        servers: [],
        note: 'No limits.'
      })
    )
    await promise
    expect(calls[0]).toEqual({
      method: 'researchGpu.status',
      params: { server: 'alpha', all: undefined },
      options: undefined
    })
  })

  it('refuses --server together with --all', async () => {
    const { promise } = run(
      RESEARCH_GPU_HANDLERS,
      ['gpu', 'status', '--all', '--server', 'alpha'],
      () => ({})
    )
    await expect(promise).rejects.toThrow('Pass --server or --all, not both.')
  })
})

describe('research status for a Run sent to another server', () => {
  it('says where it is, when results last came home, and what stayed on the server', async () => {
    const status = {
      run: {
        name: 'lora/run-1',
        host: 'ALPHA',
        projectPath: '/srv/paper',
        dir: '/srv/paper/.aster/x'
      },
      execution: {
        state: 'running',
        observedAt: '2026-12-14T10:00:00.000Z',
        exitCode: null,
        source: 'aster-remote'
      },
      job: null,
      launch: null,
      code: null,
      metrics: { rows: 0, malformed: 0, partial: false, last: null, series: [] },
      log: { lines: [], truncated: false, state: 'empty', reason: null },
      recordedOn: null,
      remote: {
        server: 'Beta',
        phase: 'running',
        runDirectory: '/scratch/me/.aster-remote/paper/run-1',
        artifacts: ['/scratch/me/.aster-remote/paper/run-1/repo/ckpt/best.pt@Beta'],
        syncedAt: '2026-12-14T10:00:00.000Z',
        error: null
      },
      watches: [],
      warnings: []
    }
    const { promise } = run(
      RESEARCH_RUN_HANDLERS,
      ['research', 'status', '--run', 'lora/run-1'],
      () => status
    )
    await promise
    expect(stdout).toContain(
      'Sent to Beta: running, its folder there is /scratch/me/.aster-remote/paper/run-1; results last copied here at 2026-12-14T10:00:00.000Z'
    )
    expect(stdout).toContain(
      'Left on Beta: /scratch/me/.aster-remote/paper/run-1/repo/ckpt/best.pt@Beta'
    )
  })
})
