// Why: the host's one inbox (docs/ASTER-MAC-OFF.md D4) is what a phone with the Mac closed reads.
// Every kind is derived here from real harness records (or the host's own state where a kind has
// no record), and each item binds exactly what its deciding method checks.
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type * as RepoWorktrees from '../../repo-worktrees'
import {
  changeGraph,
  defineGraph,
  openAttempt
} from '../../../research-harness/research-graph-records.mjs'
import { proposeMemory } from '../../../research-harness/research-memory-store.mjs'
import { createExperiment, createRun } from '../../../research-harness/research-project.mjs'
import { addProposal, decideProposal } from '../../../research-harness/research-proposals.mjs'
import { setWritingSkeleton } from '../../../research-harness/research-writing-skeleton.mjs'
import type { Repo } from '../../../shared/repo-types'
import {
  parseResearchInboxList,
  RESEARCH_INBOX_DECIDE_METHODS,
  RESEARCH_INBOX_ITEM_KINDS,
  RESEARCH_RECORD_CHANGED_CODE,
  type ResearchInboxItemKind
} from '../../../shared/research/research-inbox'
import type { ResearchWatch } from '../../../shared/research/research-run-watch'
import { getRepoMainWorktreeId } from '../../../shared/worktree/id'
import { invalidateAuthorizedRootsCache } from '../../ipc/registered-worktree-roots-cache'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { decideResearchGraphNode } from '../graph/research-graph-api'
import { createResearchMirrorStore } from '../mirror/research-mirror-store'
import { resolveResearchProjectRoot } from '../research-project-files'
import { createMemoryResearchAttentionStateStore } from './research-attention-state'
import { ResearchAttentionService } from './research-attention-service'
import { guardResearchProposalDecision } from './research-proposal-decision-guard'

vi.mock('../../repo-worktrees', async () => ({
  ...(await vi.importActual<typeof RepoWorktrees>('../../repo-worktrees')),
  listRepoWorktreeGraph: vi.fn(async () => [])
}))

const HOUR_MS = 60 * 60_000
let parent: string
let project: string
let worktreeId: string
let runtime: OrcaRuntimeService
let desktopAttached: boolean | null
let watches: ResearchWatch[]

function fakeRuntime(): OrcaRuntimeService {
  const repo: Repo = {
    id: 'repo-1',
    path: project,
    displayName: 'lora',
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
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the inbox uses only the repo list, the worktree lookup, the store's roots and the runtime id.
  return {
    getRuntimeId: () => 'server-runtime',
    listVisibleRepos: () => [repo],
    requireStore: () => store,
    resolveRuntimeFileTarget: async (selector: string) => {
      if (selector !== `id:${getRepoMainWorktreeId(repo)}`) {
        throw new Error('Worktree not found.')
      }
      return { worktree: { path: project }, executionHostId: 'local' }
    }
  } as unknown as OrcaRuntimeService
}

const mirrorRequest = (server: string, digest: string) => ({
  schema: 'aster_mirror_request/v1',
  digest,
  server,
  home: 'ALPHA',
  project: { name: 'proj', homePath: project },
  base: '/scratch/me',
  datasets: {},
  env: {},
  need: 'no-desktop'
})

function failedWatch(): ResearchWatch {
  const at = new Date(Date.now() - 5 * 60_000).toISOString()
  const cursor = { offset: 0, size: null, mtimeMs: null }
  return {
    kind: 'run',
    id: 'w-abcdef12',
    createdAt: at,
    conditions: ['exit'],
    notify: 'self',
    message: null,
    owner: { terminalHandle: null, paneKey: null, agentSessionId: 'chat-1' },
    state: 'done',
    endedAt: at,
    logCursor: cursor,
    lastProgressAt: at,
    lastCheckedAt: at,
    lastError: null,
    fired: [
      {
        condition: 'exit',
        implicit: false,
        firedAt: at,
        evidence: 'exited 0',
        runState: { execution: 'succeeded', executionSource: null, job: null, jobReason: null },
        lastMetrics: null,
        notifiedAt: at,
        delivery: {
          state: 'failed',
          attempts: 1,
          lastAttemptAt: at,
          deliveredAt: null,
          detail: 'the chat is gone'
        }
      }
    ],
    run: {
      targetId: null,
      hostLabel: null,
      projectPath: project,
      experiment: 'main',
      runId: 'seed-1'
    },
    metricsCursor: cursor,
    lastMetrics: null,
    runState: null
  }
}

/** A job watch whose wake-up was kept because its chat's tab was closed. */
function parkedWatch(): ResearchWatch {
  const watch = failedWatch()
  const [event] = watch.fired
  return {
    ...watch,
    id: 'w-parked12',
    owner: { terminalHandle: null, paneKey: null, agentSessionId: 'chat-closed' },
    fired: [
      {
        ...event,
        delivery: {
          ...event.delivery,
          state: 'parked',
          detail: "the owner chat's tab is closed",
          parked: { reason: 'owner-closed', at: event.firedAt, notifiedAt: event.firedAt }
        }
      }
    ]
  }
}

async function seedRecords(): Promise<void> {
  await createExperiment(project, 'Main')
  const common = { experiment: 'main', rationale: 'why', command: 'python train.py' }
  await addProposal(project, { ...common, title: 'Rerun seed 2' })
  await addProposal(project, {
    ...common,
    title: 'Run on Beta',
    placement: { schema: 'aster_placement/v1', digest: 'ab12cd34ef56ab78', server: 'Beta' }
  })
  await addProposal(project, {
    ...common,
    title: 'Register a mirror on Beta',
    mirror: mirrorRequest('Beta', 'a1b2c3d4e5f60718')
  })
  // Approved from a phone before hosts refused that: no mirror behind it, so still owed.
  await addProposal(project, {
    ...common,
    title: 'Register a mirror on Gamma',
    mirror: mirrorRequest('Gamma', 'b1b2c3d4e5f60718')
  })
  await decideProposal(project, {
    experiment: 'main',
    id: 'proposal-4',
    decision: 'approved',
    note: null,
    by: 'user'
  })
  await mkdir(join(project, '.aster', 'plans', 'ablations'), { recursive: true })
  await writeFile(
    join(project, '.aster', 'plans', 'ablations', 'plan.json'),
    JSON.stringify({
      schema: 'aster.plan/v1',
      id: 'ablations',
      title: 'Ablations for the rebuttal',
      revision: 2,
      status: 'submitted',
      updatedAt: '2026-12-15T01:00:00.000Z'
    })
  )
  await proposeMemory(project, { type: 'decision', summary: 'Use seeds 0-2' }, { env: {} })
  await setWritingSkeleton(project, 'intro', {
    lines: { GAP: 'Long videos overflow.' },
    by: 'agent',
    review: true
  })
  // Why: the agent's own plan, and a file from before the review flag, never wait on the person.
  await setWritingSkeleton(project, 'method', { lines: { GAP: 'Plan only.' }, by: 'agent' })
  await mkdir(join(project, '.aster', 'writing'), { recursive: true })
  await writeFile(
    join(project, '.aster', 'writing', 'abstract.skeleton.md'),
    '---\nsection: abstract\nstatus: draft\nupdatedAt: 2026-12-01T00:00:00.000Z\nupdatedBy: agent\n---\n\nGAP: Older outline nobody asked for.\n'
  )
  await defineGraph(project, {
    name: 'Gate',
    experiment: 'main',
    nodes: [{ id: 'approve', kind: 'run', human: true, prompt: 'Approve 8 GPUs for 12 h?' }]
  })
  await changeGraph(project, 'gate', (record, now) =>
    openAttempt(record, 'approve', { lane: 'person' }, now)
  )
  await defineGraph(project, {
    name: 'Slow',
    experiment: 'main',
    nodes: [{ id: 'train', kind: 'run', run: { command: 'python train.py' } }]
  })
  await changeGraph(project, 'slow', (record) =>
    openAttempt(record, 'train', { lane: 'manual' }, new Date(Date.now() - 2 * HOUR_MS))
  )
  const run = await createRun(project, {
    experiment: 'main',
    id: 'far-1',
    name: 'far',
    command: 'python x.py'
  })
  const manifest = z
    .record(z.string(), z.unknown())
    .parse(JSON.parse(await readFile(run.paths.manifest, 'utf8')))
  await writeFile(
    run.paths.manifest,
    JSON.stringify({
      ...manifest,
      execution: {
        state: 'running',
        reportedBy: 'manifest',
        observedAt: '2026-12-15T02:00:00.000Z'
      },
      remote: { server: 'Beta', phase: 'running', route: 'desktop' }
    })
  )
}

function service(): ResearchAttentionService {
  const attention = new ResearchAttentionService({
    state: createMemoryResearchAttentionStateStore(),
    mirrors: createResearchMirrorStore(() => join(parent, 'research-mirrors.json')),
    watches: async () => watches,
    desktopAttached: () => desktopAttached,
    claims: async () => ({
      audit: {
        exists: true,
        summary: { total: 1, verified: 0, mismatch: 1, missingEvidence: 0, stale: 0 },
        claims: [
          {
            id: 'acc-main',
            text: 'Accuracy 91.2',
            status: 'mismatch',
            reasons: [],
            evidence: [],
            manuscript: null,
            location: { file: 'paper/main.tex', line: 12 }
          }
        ]
      },
      scan: {
        files: ['paper/main.tex'],
        numbers: 3,
        backed: 1,
        unbacked: [{ file: 'paper/main.tex', line: 20, text: '87.5', context: '' }]
      }
    }),
    now: () => new Date()
  })
  attention.bindRuntime(runtime)
  return attention
}

async function seedSignals(attention: ResearchAttentionService): Promise<void> {
  await attention.ingest({
    kind: 'escalation',
    project: null,
    worktreeId,
    ref: { notice: 'n-1', rule: 'rule-escalation', paneKey: null, agentSessionId: 'chat-1' },
    title: 'An agent keeps hitting a blocked step',
    urgency: 'high'
  })
  // B's dispatcher names the project; the service finds its workspace.
  await attention.ingest({
    kind: 'held-job',
    project,
    worktreeId: null,
    ref: { jobId: '4242', gpus: 8, server: null },
    title: 'Job 4242 waits for 8 GPUs',
    urgency: 'high'
  })
}

beforeAll(async () => {
  for (const name of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'AI_AGENT', 'CODEX_THREAD_ID']) {
    vi.stubEnv(name, '')
  }
  parent = await realpath(await mkdtemp(join(tmpdir(), 'aster-inbox-')))
  project = join(parent, 'proj')
  await mkdir(project)
  await seedRecords()
  runtime = fakeRuntime()
  worktreeId = getRepoMainWorktreeId({ id: 'repo-1', path: project })
}, 60_000)

afterAll(async () => {
  vi.unstubAllEnvs()
  await rm(parent, { recursive: true, force: true })
})

beforeEach(() => {
  invalidateAuthorizedRootsCache()
  desktopAttached = false
  watches = [failedWatch(), parkedWatch()]
})

describe('the research inbox on the host', () => {
  it('lists every kind from its records, each with the method that decides it', async () => {
    const attention = service()
    await seedSignals(attention)
    const list = await attention.list(runtime)
    // What a phone reads back: every item is one this build knows.
    const parsed = parseResearchInboxList(JSON.parse(JSON.stringify(list)))
    expect(parsed.skipped).toBe(0)
    expect(parsed.unreadable).toEqual([])
    expect(new Set(parsed.items.map((item) => item.kind))).toEqual(
      new Set(RESEARCH_INBOX_ITEM_KINDS)
    )
    for (const item of parsed.items) {
      expect(item.decideMethod, item.kind).toBe(RESEARCH_INBOX_DECIDE_METHODS[item.kind])
      expect(item.worktreeId).toBe(worktreeId)
      expect(item.projectName).toBe('lora')
      expect(item.urgency).toBe(
        ['graph-node', 'placement', 'held-job', 'escalation'].includes(item.kind)
          ? 'high'
          : 'normal'
      )
    }
    const mirrors = parsed.items.filter((item) => item.kind === 'mirror')
    expect(mirrors.map((item) => item.ref)).toEqual(
      expect.arrayContaining([
        { experiment: 'main', proposal: 'proposal-3', server: 'Beta' },
        { experiment: 'main', proposal: 'proposal-4', server: 'Gamma' }
      ])
    )
    expect(parsed.items.find((item) => item.kind === 'watch-parked')?.ref).toEqual({
      owner: 'chat-closed',
      chat: null,
      jobs: 0,
      runs: 1
    })
    expect(parsed.items.find((item) => item.kind === 'remote-run-paused')?.ref).toEqual({
      run: 'main/far-1',
      server: 'Beta'
    })
    expect(parsed.items.find((item) => item.kind === 'plan')?.ref).toEqual({
      plan: 'ablations',
      revision: 2
    })
    // Only the outline the person was asked about: not the agent's plan, not an older file.
    expect(parsed.items.filter((item) => item.kind === 'skeleton').map((item) => item.ref)).toEqual(
      [{ section: 'intro' }]
    )
    // One workspace by its selector reads the same.
    expect((await attention.list(runtime, `id:${worktreeId}`)).items).toEqual(list.items)
    await expect(attention.list(runtime, project)).rejects.toThrow(/id:<worktree id>/u)
  })

  it("names the phrase behind every title the host built, and none behind a record's own", async () => {
    const attention = service()
    await seedSignals(attention)
    const parsed = parseResearchInboxList(JSON.parse(JSON.stringify(await attention.list(runtime))))
    const words = new Map(
      parsed.items.map((item) => [item.kind, { key: item.titleKey, params: item.titleParams }])
    )
    expect(words.get('watch-failure')).toEqual({
      key: 'watch-failure.run',
      params: { run: 'main/seed-1' }
    })
    expect(words.get('watch-parked')).toEqual({ key: 'watch-parked', params: undefined })
    expect(words.get('remote-run-paused')).toEqual({
      key: 'remote-run-paused',
      params: { run: 'main/far-1', server: 'Beta' }
    })
    expect(words.get('claim-unbacked')).toEqual({
      key: 'claim-unbacked',
      params: { count: 1, file: 'paper/main.tex' }
    })
    expect(words.get('skeleton')).toEqual({ key: 'skeleton', params: { section: 'intro' } })
    expect(words.get('held-job')).toEqual({ key: 'held-job', params: { jobId: '4242' } })
    expect(words.get('escalation')).toEqual({
      key: 'escalation.rule-escalation',
      params: undefined
    })
    // A proposal's, a plan's, a memory's, a claim's or a graph's title is its own text.
    for (const kind of [
      'proposal',
      'placement',
      'mirror',
      'plan',
      'memory',
      'graph-node',
      'graph-stuck',
      'claim-mismatch'
    ] as const) {
      expect(words.get(kind)?.key, kind).toBeUndefined()
    }
    // The English words stay, for a phone that does not know the phrase.
    expect(parsed.items.find((item) => item.kind === 'skeleton')?.title).toBe(
      'Confirm the intro outline'
    )
  })

  it('binds each item to exactly what its deciding method checks', async () => {
    const attention = service()
    const { items } = await attention.list(runtime)
    const root = await resolveResearchProjectRoot(runtime, `id:${worktreeId}`)
    const proposal = items.find((item) => item.kind === 'proposal')
    expect(proposal?.kind).toBe('proposal')
    if (proposal?.kind !== 'proposal') {
      return
    }
    await expect(
      guardResearchProposalDecision(root, {
        experiment: proposal.ref.experiment,
        id: proposal.ref.proposal,
        decision: 'rejected',
        expectedHash: proposal.contentHash
      })
    ).resolves.toBeUndefined()
    const gate = items.find((item) => item.kind === 'graph-node')
    if (gate?.kind !== 'graph-node') {
      throw new Error('no graph node item')
    }
    const decided = await decideResearchGraphNode(runtime, {
      worktree: `id:${worktreeId}`,
      id: gate.ref.graph,
      node: gate.ref.node,
      decision: 'approved',
      note: null,
      expectedHash: gate.contentHash
    })
    expect(decided.graph.nodes.find((node) => node.id === 'approve')?.state).toBe('accepted')
    expect((await attention.list(runtime)).items.some((item) => item.kind === 'graph-node')).toBe(
      false
    )
  })

  it('hides a dismissed item until its record changes, and refuses a stale dismiss', async () => {
    const attention = service()
    const { items } = await attention.list(runtime)
    const memory = items.find((item) => item.kind === 'memory')
    if (!memory) {
      throw new Error('no memory item')
    }
    const params = { worktree: `id:${worktreeId}`, id: memory.id }
    await expect(
      attention.dismiss(runtime, { ...params, expectedHash: '0'.repeat(32) })
    ).rejects.toMatchObject({ code: RESEARCH_RECORD_CHANGED_CODE })
    await expect(
      attention.dismiss(runtime, { ...params, expectedHash: memory.contentHash })
    ).resolves.toEqual({ dismissed: true })
    expect((await attention.list(runtime)).items.some((item) => item.id === memory.id)).toBe(false)
    expect((await attention.derive(runtime)).items.some((item) => item.id === memory.id)).toBe(true)
    await expect(attention.dismiss(runtime, { ...params, id: 'memory:nope' })).resolves.toEqual({
      dismissed: false
    })
  })

  it('drops a held job once resolved, and lists Runs paused only while no desktop is attached', async () => {
    const attention = service()
    await seedSignals(attention)
    await attention.ingest({
      kind: 'held-job',
      project,
      worktreeId: null,
      ref: { jobId: '4242', gpus: 8, server: null },
      title: 'released',
      urgency: 'high',
      resolved: true
    })
    desktopAttached = true
    const kinds = (await attention.list(runtime)).items.map((item) => item.kind)
    expect(kinds).not.toContain('held-job')
    expect(kinds).toContain('escalation')
    expect(kinds).not.toContain('remote-run-paused')
  })

  it('pushes each new decision once, and tells a paused Run to its chats once', async () => {
    const attention = service()
    await seedSignals(attention)
    const first = await attention.takeUnpushed(runtime)
    const pushedKinds = new Set(first.map((item) => item.kind))
    expect(pushedKinds).toContain('held-job')
    expect(pushedKinds).toContain('mirror')
    // A closed chat's waiting results reach the phone as their inbox item, batched like the rest.
    expect(pushedKinds).toContain('watch-parked')
    // Escalations and watch problems push as notices; unbacked numbers never push.
    const notices: readonly ResearchInboxItemKind[] = [
      'escalation',
      'watch-failure',
      'claim-unbacked'
    ]
    for (const kind of notices) {
      expect(pushedKinds.has(kind), kind).toBe(false)
    }
    expect(await attention.takeUnpushed(runtime)).toEqual([])
    const paused = await attention.takeUntoldPausedRuns(runtime)
    expect(paused.map((item) => item.ref.run)).toEqual(['main/far-1'])
    expect(await attention.takeUntoldPausedRuns(runtime)).toEqual([])
  })
})
