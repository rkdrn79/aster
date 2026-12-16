import '../unused-default-rpc-methods.test-fixture'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as RepoWorktrees from '../../../repo-worktrees'
import { proposeMemory } from '../../../../research-harness/research-memory-store.mjs'
import { setWritingSkeleton } from '../../../../research-harness/research-writing-skeleton.mjs'
import type { Repo } from '../../../../shared/repo-types'
import { RESEARCH_RECORD_CHANGED_CODE } from '../../../../shared/research/research-inbox'
import { researchProposalListSchema } from '../../../../shared/research/research-proposals'
import { researchContentHash } from '../../../research/attention/research-decision-binding'
import { invalidateAuthorizedRootsCache } from '../../../ipc/registered-worktree-roots-cache'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcDispatchStreamingOptions } from '../dispatcher-stream-options'
import { RpcDispatcher } from '../dispatcher'
import { RESEARCH_DECISION_METHODS } from './research-decisions'
import { RESEARCH_HOST_RECORD_METHODS } from './research-host-records'

vi.mock('../../../repo-worktrees', async () => ({
  ...(await vi.importActual<typeof RepoWorktrees>('../../../repo-worktrees')),
  listRepoWorktreeGraph: vi.fn(async () => [])
}))

const CLI = join(import.meta.dirname, '..', '..', '..', '..', 'research-harness', 'cli.mjs')
// Why: the harness refuses the person's commands inside an agent's env, as on a real host.
const AGENT_ENV = [
  'CLAUDECODE',
  'CLAUDE_CODE_ENTRYPOINT',
  'AI_AGENT',
  'GEMINI_CLI',
  'CODEX_THREAD_ID'
]

/** The person's desktop paired to this server, and a phone paired through phone access. */
const PAIRED_DESKTOP: RpcDispatchStreamingOptions = {
  caller: { kind: 'paired-device', deviceId: 'mac-1' },
  callerScope: { kind: 'runtime-paired', grants: [] }
}
const PAIRED_PHONE: RpcDispatchStreamingOptions = {
  caller: { kind: 'paired-device', deviceId: 'phone-1' },
  callerScope: { kind: 'runtime-paired', grants: [], phoneAccess: true }
}
/** An agent's `aster` CLI on this server: the runtime socket names no client. */
const AGENT_CLI: RpcDispatchStreamingOptions = {}

let parent: string
let project: string
let outside: string
let dispatcher: RpcDispatcher

function harness(args: string[]): string {
  return execFileSync(process.execPath, [CLI, ...args, '--project', project], {
    cwd: project,
    stdio: 'pipe',
    env: { PATH: process.env.PATH ?? '' }
  }).toString()
}

/** A server runtime whose only workspace (`id:wt-1`) is the temp project. */
function fakeServerRuntime(): OrcaRuntimeService {
  const repo: Repo = {
    id: 'repo-1',
    path: project,
    displayName: 'project',
    badgeColor: '#000000',
    addedAt: 1,
    kind: 'git'
  }
  const store = {
    getRepos: () => [repo],
    getProjectGroups: () => [],
    getFolderWorkspaces: () => [],
    getSettings: () => ({})
  }
  const worktrees: Record<string, string> = { 'id:wt-1': project, 'id:wt-out': outside }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: these methods use only the worktree lookup, the store's roots and the runtime id.
  return {
    getRuntimeId: () => 'server-runtime',
    requireStore: () => store,
    resolveRuntimeFileTarget: async (selector: string) => {
      const path = worktrees[selector]
      if (!path) {
        throw new Error('Worktree not found.')
      }
      return { worktree: { path }, executionHostId: 'local' }
    }
  } as unknown as OrcaRuntimeService
}

async function call(
  method: string,
  params: Record<string, unknown>,
  options: RpcDispatchStreamingOptions = PAIRED_DESKTOP
) {
  return dispatcher.dispatch(
    { id: method, authToken: 'token', method, params: { worktree: 'id:wt-1', ...params } },
    options
  )
}

async function ledger(experiment: string): Promise<Record<string, unknown>[]> {
  const text = await readFile(
    join(project, '.aster', 'experiments', experiment, 'proposals.jsonl'),
    'utf8'
  )
  return text
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
}

beforeAll(async () => {
  for (const name of AGENT_ENV) {
    vi.stubEnv(name, '')
  }
  parent = await realpath(await mkdtemp(join(tmpdir(), 'aster-host-records-')))
  project = join(parent, 'project')
  outside = join(parent, 'outside')
  await mkdir(project)
  await mkdir(outside)
  await writeFile(join(outside, 'secret.md'), 'not yours\n')
  harness(['init'])
  harness(['experiment', '--name', 'Seeds'])
  for (const title of ['Rerun seed 2', 'Rerun seed 3']) {
    harness([
      'proposal',
      'add',
      '--experiment',
      'seeds',
      '--title',
      title,
      '--rationale',
      'One more seed shows the noise.',
      '--command',
      'node train.mjs --seed 2'
    ])
  }
  await proposeMemory(
    project,
    { type: 'decision', summary: 'Use seeds 0-2 for every LoRA comparison' },
    { env: {} }
  )
  await setWritingSkeleton(project, 'intro', {
    lines: {
      GAP: 'Long videos overflow the KV cache.',
      'WHY-NOT': 'Eviction drops the frames that matter.',
      INSIGHT: 'Frames repeat; their keys compress.',
      APPROACH: 'Merge similar keys per segment.',
      EVIDENCE: 'Same accuracy at a third of the memory.'
    },
    by: 'agent'
  })
  await mkdir(join(project, 'notes'))
  await writeFile(join(project, 'notes', 'table.md'), '| a | b |\n')
  dispatcher = new RpcDispatcher({
    runtime: fakeServerRuntime(),
    methods: [...RESEARCH_DECISION_METHODS, ...RESEARCH_HOST_RECORD_METHODS]
  })
}, 60_000)

afterAll(async () => {
  vi.unstubAllEnvs()
  await rm(parent, { recursive: true, force: true })
})

beforeEach(() => {
  invalidateAuthorizedRootsCache()
})

describe('research records on the server that owns the workspace', () => {
  it('answers the reads the cards poll, to anyone, including the server’s own CLI', async () => {
    const proposals = await call(
      'researchProposals.list',
      { experiment: 'seeds', state: 'pending' },
      AGENT_CLI
    )
    expect(proposals).toMatchObject({ ok: true, result: { unreadable: [] } })
    const memory = await call('researchMemory.list', { view: 'current' }, AGENT_CLI)
    expect(memory).toMatchObject({
      ok: true,
      result: { records: [{ id: 'mem-1', state: 'pending' }] }
    })
    const skeletons = await call('researchWriting.skeletons', {}, AGENT_CLI)
    expect(skeletons).toMatchObject({
      ok: true,
      result: expect.arrayContaining([
        expect.objectContaining({ section: 'intro', status: 'draft' })
      ])
    })
    const claims = await call('researchClaims.audit', {}, AGENT_CLI)
    expect(claims).toMatchObject({ ok: true, result: { exists: false } })
  })

  it('records a proposal decision from the paired desktop as the person’s', async () => {
    const response = await call('researchProposals.decide', {
      experiment: 'seeds',
      id: 'proposal-1',
      decision: 'approved',
      note: 'Go.'
    })
    expect(response).toMatchObject({
      ok: true,
      result: { proposal: { id: 'proposal-1', state: 'approved', decision: { by: 'user' } } }
    })
    expect((await ledger('seeds')).at(-1)).toMatchObject({
      type: 'decision',
      target: 'proposal-1',
      by: 'user'
    })
  })

  it('records a memory decision from a paired phone on the server', async () => {
    const response = await call(
      'researchMemory.decide',
      { id: 'mem-1', decision: 'approved', reason: null, note: null },
      PAIRED_PHONE
    )
    expect(response).toMatchObject({
      ok: true,
      result: { record: { id: 'mem-1', state: 'approved', decision: { by: 'user' } } }
    })
  })

  it('undoes a retire from the paired desktop, and refuses a second undo in plain words', async () => {
    await call('researchMemory.retire', { id: 'mem-1' }, PAIRED_DESKTOP)
    const restored = await call('researchMemory.restore', { id: 'mem-1' }, PAIRED_DESKTOP)
    expect(restored).toMatchObject({
      ok: true,
      result: { record: { id: 'mem-1', state: 'approved', retired: null } }
    })
    const again = await call('researchMemory.restore', { id: 'mem-1' }, PAIRED_DESKTOP)
    expect(again).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining('already back in memory') }
    })
  })

  it('confirms a skeleton for the person', async () => {
    const response = await call('researchWriting.skeletonConfirm', { section: 'intro' })
    expect(response).toMatchObject({ ok: true, result: { section: 'intro', status: 'confirmed' } })
  })

  it('refuses every decision from the server’s own CLI, before it touches a record', async () => {
    const before = await ledger('seeds')
    const decisions: [string, Record<string, unknown>][] = [
      [
        'researchProposals.decide',
        { experiment: 'seeds', id: 'proposal-2', decision: 'approved', note: null }
      ],
      ['researchProposals.handoff', { experiment: 'seeds', id: 'proposal-1', sessionId: 'chat-9' }],
      ['researchPlans.budget', { plan: 'main', gpuHours: 10 }],
      ['researchPlans.approve', { plan: 'main', revision: 1, cuts: [], decisions: [] }],
      ['researchPlans.proposeStage', { plan: 'main', stage: 'pilot' }],
      ['researchClaims.refresh', { claim: 'c1' }],
      ['researchMemory.decide', { id: 'mem-1', decision: 'rejected', reason: null, note: null }],
      ['researchMemory.edit', { id: 'mem-1', pinned: true }],
      ['researchMemory.retire', { id: 'mem-1' }],
      ['researchMemory.restore', { id: 'mem-1' }],
      ['researchWriting.skeletonSet', { section: 'intro', lines: { GAP: 'x' } }],
      ['researchWriting.skeletonConfirm', { section: 'intro' }],
      [
        'researchFindings.add',
        {
          experiment: 'seeds',
          check: 'note',
          severity: 'warn',
          layer: 'integrity',
          text: 'x',
          runs: []
        }
      ],
      [
        'researchFindings.setStatus',
        { experiment: 'seeds', id: 'f-1', status: 'dismissed', note: null }
      ],
      ['researchBrief.update', { experiment: 'seeds', patch: { question: 'Why?' } }],
      [
        'researchRatings.add',
        {
          experiment: 'seeds',
          sampleId: 's1',
          run: 'seeds/run-1',
          against: null,
          verdict: 'good',
          tags: [],
          note: null,
          blind: false
        }
      ]
    ]
    for (const [method, params] of decisions) {
      const response = await call(method, params, AGENT_CLI)
      expect(response, method).toMatchObject({
        ok: false,
        error: { message: expect.stringContaining('the person’s decision') }
      })
    }
    expect(await ledger('seeds')).toEqual(before)
  })

  it('refuses a decision bound to a record that changed since the person saw it', async () => {
    const before = await ledger('seeds')
    const stale = '0'.repeat(32)
    const bound: [string, Record<string, unknown>][] = [
      [
        'researchProposals.decide',
        {
          experiment: 'seeds',
          id: 'proposal-2',
          decision: 'rejected',
          note: null,
          expectedHash: stale
        }
      ],
      [
        'researchMemory.decide',
        { id: 'mem-1', decision: 'rejected', reason: null, note: null, expectedHash: stale }
      ],
      ['researchWriting.skeletonConfirm', { section: 'intro', expectedHash: stale }],
      ['researchClaims.refresh', { claim: 'c1', expectedHash: stale }]
    ]
    for (const [method, params] of bound) {
      const response = await call(method, params, PAIRED_PHONE)
      expect(response, method).toMatchObject({
        ok: false,
        error: { code: RESEARCH_RECORD_CHANGED_CODE }
      })
    }
    expect(await ledger('seeds')).toEqual(before)
  })

  it('records a decision bound to the proposal exactly as the phone listed it', async () => {
    const listed = await call(
      'researchProposals.list',
      { experiment: 'seeds', state: 'all' },
      PAIRED_PHONE
    )
    if (!listed.ok) {
      throw new Error('list failed')
    }
    const { proposals } = researchProposalListSchema.parse(listed.result)
    const seen = proposals.find((proposal) => proposal.id === 'proposal-2')
    const response = await call(
      'researchProposals.decide',
      {
        experiment: 'seeds',
        id: 'proposal-2',
        decision: 'rejected',
        note: null,
        expectedHash: researchContentHash(seen)
      },
      PAIRED_PHONE
    )
    expect(response).toMatchObject({
      ok: true,
      result: { proposal: { id: 'proposal-2', state: 'rejected' } }
    })
  })

  it('refuses a workspace it does not know, and paths outside the one it does', async () => {
    const unknown = await call('researchMemory.list', { worktree: 'id:wt-9' })
    expect(unknown).toMatchObject({ ok: false, error: { message: 'Worktree not found.' } })
    // A folder no repo or workspace of this server registers, even when a selector names it.
    const unregistered = await call('researchMemory.list', { worktree: 'id:wt-out' })
    expect(unregistered).toMatchObject({ ok: false })
    const escaped = await call('researchAnalysis.read', { path: '../outside/secret.md' })
    expect(escaped).toMatchObject({ ok: false })
    expect(JSON.stringify(escaped)).not.toContain('not yours')
    const absolute = await call('researchRatings.rubric', { path: join(outside, 'secret.md') })
    expect(absolute).toMatchObject({ ok: false })
    const inside = await call('researchAnalysis.read', { path: 'notes/table.md' })
    expect(inside).toMatchObject({
      ok: true,
      result: { path: 'notes/table.md', content: '| a | b |\n', truncated: false }
    })
  })

  it('organizes one Run or one Experiment, never both or neither', async () => {
    const neither = await call('researchOrganize.organize', {})
    expect(neither).toMatchObject({ ok: false, error: { message: expect.stringMatching(/one/) } })
    const experiment = await call('researchOrganize.organize', { experiment: 'seeds' }, AGENT_CLI)
    expect(experiment).toMatchObject({ ok: true, result: { organized: 0 } })
  })
})
