import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ResearchRunWatchCreated,
  ResearchRunWatchSummary
} from '../../shared/research/research-run-agent-status'
import { normalizeCommandPositionals, parseArgs, specPaths, validateCommandAndFlags } from '../args'
import { RuntimeClient } from '../runtime-client'
import { RESEARCH_RUN_COMMAND_SPECS } from '../specs/research-runs'
import { RESEARCH_RUN_HANDLERS } from './research-runs'

let stdout = ''

beforeEach(() => {
  stdout = ''
  vi.spyOn(console, 'log').mockImplementation((...parts: unknown[]) => {
    stdout += `${parts.join(' ')}\n`
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function summary(
  id: string,
  jobId: string,
  extra: Partial<ResearchRunWatchSummary> = {}
): ResearchRunWatchSummary {
  return {
    id,
    kind: 'job',
    run: `job ${jobId}`,
    job: { jobId, name: null, state: null, stdoutPath: null },
    targetId: null,
    host: 'local',
    projectPath: '',
    conditions: ['exit'],
    notify: 'self',
    owner: 'chat abc',
    message: null,
    state: 'active',
    sweep: null,
    createdAt: '2026-12-14T10:00:00.000Z',
    endedAt: null,
    lastCheckedAt: null,
    lastError: null,
    fired: [],
    ...extra
  }
}

async function run(argv: string[], answer: unknown): Promise<{ calls: unknown[][] }> {
  const parsed = normalizeCommandPositionals(
    RESEARCH_RUN_COMMAND_SPECS,
    parseArgs(argv, RESEARCH_RUN_COMMAND_SPECS.flatMap(specPaths), RESEARCH_RUN_COMMAND_SPECS)
  )
  validateCommandAndFlags(RESEARCH_RUN_COMMAND_SPECS, parsed)
  const calls: unknown[][] = []
  const client = new RuntimeClient('/tmp/aster-watch-cli-unused', 1000, null, null)
  vi.spyOn(client, 'call').mockImplementation(async (method, params) => {
    calls.push([method, params])
    return { id: 'r1', ok: true, result: answer, _meta: { runtimeId: 'rt' } }
  })
  await RESEARCH_RUN_HANDLERS[parsed.commandPath.join(' ')]({
    flags: parsed.flags,
    client,
    cwd: '/work/paper',
    json: parsed.flags.has('json')
  })
  return { calls }
}

describe('research watch sweeps on the command line', () => {
  it('passes the whole target list and shows one sweep with its members', async () => {
    const sweep = { id: 's-abc1234567', until: ['all-exit' as const], size: 2 }
    const members = [
      summary('w-aaaaaaaaaa', '4242', { sweep }),
      summary('w-bbbbbbbbbb', '4243', { sweep })
    ]
    const created: ResearchRunWatchCreated = {
      watch: members[0],
      warnings: [],
      sweep: { id: sweep.id, until: sweep.until, members }
    }
    const { calls } = await run(
      ['research', 'watch', '--job', '4242,4243', '--on', 'all-exit'],
      created
    )
    expect(calls[0][1]).toMatchObject({ job: '4242,4243', on: ['all-exit'] })
    expect(stdout).toContain(
      'Watching 2 jobs as sweep s-abc1234567 until all-exit: w-aaaaaaaaaa, w-bbbbbbbbbb.'
    )
    expect(stdout).toContain('One wake-up for the whole set.')
    expect(stdout).toContain('end your turn')
  })

  it('lists held events with the command that wakes them', async () => {
    const held = summary('w-aaaaaaaaaa', '4242', {
      state: 'done',
      fired: [
        {
          condition: 'exit',
          implicit: true,
          firedAt: '2026-12-14T10:00:00.000Z',
          evidence: 'SLURM job FAILED',
          delivery: {
            state: 'held',
            attempts: 0,
            lastAttemptAt: null,
            deliveredAt: null,
            detail: 'fired while Aster was not running; it waits for you to wake the agent'
          }
        }
      ]
    })
    await run(['research', 'watch', 'list'], { watches: [held] })
    expect(stdout).toContain('[held: fired while Aster was not running')
    expect(stdout).toContain('Wake the agent now: aster research watch wake w-aaaaaaaaaa')
  })

  it('wakes by id or for all, and refuses neither or both', async () => {
    const byId = await run(['research', 'watch', 'wake', 'w-aaaaaaaaaa'], { released: 2 })
    expect(byId.calls[0]).toEqual(['researchRun.watchWake', { id: 'w-aaaaaaaaaa', all: undefined }])
    expect(stdout).toContain('Woke the agent for 2 held events.')
    const all = await run(['research', 'watch', 'wake', '--all'], { released: 0 })
    expect(all.calls[0]).toEqual(['researchRun.watchWake', { id: undefined, all: true }])
    expect(stdout).toContain('Nothing is held for that.')
    await expect(run(['research', 'watch', 'wake'], {})).rejects.toThrow(
      'Pass a watch or sweep id, or --all.'
    )
    await expect(run(['research', 'watch', 'wake', 'w-1', '--all'], {})).rejects.toThrow(
      'Pass a watch or sweep id, or --all.'
    )
  })

  it('says a watch was reused when the chat already watched the job, so the agent ends its turn', async () => {
    const existing = summary('w-aaaaaaaaaa', '1537')
    await run(['research', 'watch', '--job', '1537', '--on', 'exit'], {
      watch: existing,
      warnings: [],
      reused: true
    } satisfies ResearchRunWatchCreated)
    expect(stdout).toContain(
      'Reused: this chat already watches SLURM job 1537 (local) as w-aaaaaaaaaa on exit, so no new watch was made.'
    )
    expect(stdout).toContain('end your turn')
  })

  it('names the plain watches a new sweep replaced, and a reused sweep', async () => {
    const sweep = { id: 's-abc1234567', until: ['all-exit' as const], size: 2 }
    const members = [
      summary('w-aaaaaaaaaa', '4242', { sweep }),
      summary('w-bbbbbbbbbb', '4243', { sweep })
    ]
    await run(['research', 'watch', '--job', '4242,4243', '--on', 'all-exit'], {
      watch: members[0],
      warnings: [],
      sweep: { id: sweep.id, until: sweep.until, members },
      replaced: ['w-cccccccccc']
    } satisfies ResearchRunWatchCreated)
    expect(stdout).toContain(
      'Cancelled w-cccccccccc: they watched the same jobs for this chat, and this sweep now wakes you for them.'
    )
    stdout = ''
    await run(['research', 'watch', '--job', '4242,4243', '--on', 'all-exit'], {
      watch: members[0],
      warnings: [],
      sweep: { id: sweep.id, until: sweep.until, members },
      reused: true
    } satisfies ResearchRunWatchCreated)
    expect(stdout).toContain(
      'Reused: this chat already watches these 2 jobs as sweep s-abc1234567 until all-exit'
    )
  })

  it('lists a parked event with what the person can do about it', async () => {
    const parked = summary('w-aaaaaaaaaa', '1590', {
      state: 'done',
      fired: [
        {
          condition: 'exit',
          implicit: true,
          firedAt: '2026-12-14T10:00:00.000Z',
          evidence: 'SLURM job COMPLETED',
          delivery: {
            state: 'parked',
            attempts: 1,
            lastAttemptAt: '2026-12-14T10:00:05.000Z',
            deliveredAt: null,
            detail:
              "the owner chat's tab is closed; kept until you reopen it or another chat takes over"
          }
        }
      ]
    })
    await run(['research', 'watch', 'list'], { watches: [parked] })
    expect(stdout).toContain('[parked: the owner chat')
    expect(stdout).toContain('the person reopens it or lets another chat take over')
  })

  it('lists a duplicate Aster cancelled with the watch it duplicated', async () => {
    const duplicate = summary('w-bbbbbbbbbb', '1537', {
      state: 'cancelled',
      cancelledReason: 'duplicate of w-aaaaaaaaaa'
    })
    await run(['research', 'watch', 'list', '--all'], { watches: [duplicate] })
    expect(stdout).toContain('cancelled by Aster: duplicate of w-aaaaaaaaaa')
  })
})
