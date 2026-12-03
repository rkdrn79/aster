import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  ResearchProjectTokenUsageResult,
  ResearchTokenUsage
} from '../../shared/research/research-token-usage-api'
import {
  RESEARCH_TOKEN_CONTEXT_BANDS,
  RESEARCH_TOKEN_STEP_KINDS
} from '../../shared/research/research-token-usage-api'
import { RuntimeClient } from '../runtime-client'
import { COMMAND_SPECS } from '../specs'
import { formatTokenCount, formatTokenUsage, RESEARCH_TOKENS_HANDLERS } from './research-tokens'

const roots: string[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

function usage(overrides: Partial<ResearchTokenUsage> = {}): ResearchTokenUsage {
  const counts = {
    input: 10,
    cacheRead: 3_130_000_000,
    cacheWrite: 299_000_000,
    output: 16_600_000
  }
  return {
    sources: ['/home/me/.claude/projects/-data-lora-study'],
    files: 145,
    bytes: 631_000_000,
    since: '2026-11-23T10:00:00.000Z',
    totals: {
      ...counts,
      calls: 12_394,
      sessions: 145,
      subagentCalls: 10_620,
      subagentCacheRead: 2_318_000_000,
      compactions: 9,
      polls: 1147,
      cacheWriteAfterIdle: 20_800_000,
      maxContext: 812_000
    },
    days: [],
    steps: RESEARCH_TOKEN_STEP_KINDS.map((kind, index) => ({
      kind,
      calls: 100 * (index + 1),
      cacheRead: 100_000_000 * (index + 1)
    })),
    context: RESEARCH_TOKEN_CONTEXT_BANDS.map((band) => ({ band, calls: 1, cacheRead: 1 })),
    experiments: Array.from({ length: 9 }, (_, index) => ({
      ...counts,
      calls: 10,
      sessions: 2,
      slug: `exp-${index}`,
      name: `Exp ${index}`,
      runs: 3
    })),
    runs: [],
    unattributed: { ...counts, calls: 5, sessions: 4 },
    sessions: Array.from({ length: 10 }, (_, index) => ({
      id: `session-${index}-0000`,
      prompt: 'Train the baseline and report val loss',
      model: 'claude-opus-4-5',
      startedAt: null,
      lastAt: null,
      calls: 1203,
      subagentCalls: 0,
      cacheRead: 412_000_000,
      cacheWrite: 1,
      output: 1,
      maxContext: 734_000,
      compactions: 2,
      polls: 3,
      run: 'exp-1/seed-1'
    })),
    rereads: {
      files: 74,
      reads: 900,
      chars: 5_700_000,
      readChars: 10_800_000,
      top: Array.from({ length: 5 }, (_, index) => ({
        path: `/p/f${index}.md`,
        reads: 18,
        chars: 546_000
      }))
    },
    omitted: { experiments: 0, runs: 0, sessions: 20 },
    complete: false,
    pendingBytes: 1_200_000_000,
    ...overrides
  }
}

function result(value: ResearchTokenUsage): ResearchProjectTokenUsageResult {
  return {
    version: 1,
    catalog: 'present',
    usage: { status: 'present', value },
    readAt: '2026-11-30T10:00:00.000Z'
  }
}

describe('research tokens', () => {
  it('is a documented command with its flags', () => {
    const spec = COMMAND_SPECS.find((entry) => entry.path.join(' ') === 'research tokens')
    expect(spec?.allowedFlags).toEqual(
      expect.arrayContaining(['project', 'server', 'since', 'json'])
    )
    expect(spec?.notes?.length).toBeGreaterThan(0)
  })

  it('prints at most 40 lines, biggest steps first', () => {
    const text = formatTokenUsage(result(usage()))
    const lines = text.split('\n')
    expect(lines.length).toBeLessThanOrEqual(40)
    expect(lines[0]).toBe('Token use, since 2026-11-23 10:00 UTC: 145 sessions, 12,394 calls')
    expect(lines[1]).toContain('cache read 3.13B')
    expect(lines[5]).toMatch(/^ {2}other/)
    expect(text).toContain('… 3 more experiments')
    expect(text).toContain('(no Run)')
    expect(text).toContain('Still reading transcripts: 1.20 GB left')
  })

  it('says when no session ran in the folder', () => {
    expect(formatTokenUsage({ ...result(usage()), usage: { status: 'absent' } })).toBe(
      'No Claude Code sessions ran in this project folder on this host.'
    )
  })

  it('formats token counts compactly', () => {
    expect([999, 12_345, 98_400_000, 3_130_000_000].map(formatTokenCount)).toEqual([
      '999',
      '12.3k',
      '98.4M',
      '3.13B'
    ])
  })

  it('reads the project above the working directory over the past week by default', async () => {
    const parent = await realpath(await mkdtemp(join(tmpdir(), 'aster-tokens-cli-')))
    roots.push(parent)
    await mkdir(join(parent, 'paper', '.aster'), { recursive: true })
    await mkdir(join(parent, 'paper', 'src', 'models'), { recursive: true })
    await writeFile(join(parent, 'paper', '.aster', 'project.json'), '{}')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const client = new RuntimeClient(join(parent, 'user-data'), 1000, null, null)
    const call = vi.spyOn(client, 'call').mockResolvedValue({
      id: 'call-1',
      ok: true,
      result: result(usage()),
      _meta: { runtimeId: 'runtime-1' }
    })
    await RESEARCH_TOKENS_HANDLERS['research tokens']({
      flags: new Map(),
      client,
      cwd: join(parent, 'paper', 'src', 'models'),
      json: false
    })
    expect(call).toHaveBeenCalledWith(
      'researchProject.tokenUsage',
      {
        worktree: `path:${join(parent, 'paper')}`,
        since: '7d',
        utcOffsetMinutes: -new Date().getTimezoneOffset()
      },
      { timeoutMs: 120_000 }
    )
  })

  it('needs the project path on a server', async () => {
    await expect(
      RESEARCH_TOKENS_HANDLERS['research tokens']({
        flags: new Map([['server', 'my-cluster']]),
        client: new RuntimeClient(join(tmpdir(), 'aster-tokens-cli-unused'), 1000, null, null),
        cwd: '/tmp',
        json: false
      })
    ).rejects.toThrow('Pass --project <project root on my-cluster>.')
  })
})
