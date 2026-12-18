import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addProposal,
  decideProposal,
  handoffProposal,
  listProposals
} from '../../../research-harness/research-proposals.mjs'
import { createExperiment } from '../../../research-harness/research-project.mjs'
import { RESEARCH_RECORD_CHANGED_CODE } from '../../../shared/research/research-inbox'
import { proposalAsListed, researchContentHash } from '../attention/research-decision-binding'
import type { ResearchProjectRoot } from '../research-project-files'
import type { HostWorkerLaunchInput } from './research-host-worker-launch'
import { onResearchRunEnd, resetResearchRunEndEventsForTests } from './research-run-end-events'
import {
  MAX_ART_DIRECTOR_STARTS_PER_HOUR,
  createResearchWorkerService,
  type ResearchWorkerServiceDeps
} from './research-worker-service'
import { readResearchWorkerLedger, updateResearchWorkerLedger } from './research-worker-ledger'
import {
  forgetResearchAgentWorkerSessions,
  isResearchAgentWorkerSession
} from './research-agent-worker-sessions'

const NOW = Date.parse('2026-12-15T03:00:00.000Z')

let parent: string
let project: string
let root: ResearchProjectRoot
let clock = NOW
let launches: HostWorkerLaunchInput[]
let sessions: Map<string, { state: 'working' | 'idle' | 'missing'; outcome: string | null }>
let launchResult: (input: HostWorkerLaunchInput) => Awaited<ReturnType<Launch>>
type Launch = ResearchWorkerServiceDeps['launcher']['launch']

const careful = (name: string) => join(project, '.aster', 'figures', '.careful', name)

async function ask(slug: string, at = new Date(clock - 5_000).toISOString()): Promise<string> {
  await mkdir(join(project, '.aster', 'figures', '.careful'), { recursive: true })
  await writeFile(careful(`${slug}.json`), JSON.stringify({ version: 1, slug, wantCritic: at }))
  return at
}

function service(overrides: Partial<ResearchWorkerServiceDeps> = {}) {
  const deps: ResearchWorkerServiceDeps = {
    listProjects: async () => [{ project, worktreeId: 'wt-1' }],
    rootFor: async () => root,
    launcher: {
      launch: async (input) => {
        launches.push(input)
        return launchResult(input)
      },
      checkSession: (sessionId) => sessions.get(sessionId) ?? { state: 'missing', outcome: null }
    },
    targets: {
      harnessCli: () => '/aster/research-harness/cli.mjs',
      defaultAgent: () => 'claude',
      reviewerProvider: () => 'codex'
    },
    signIns: () => ({ claude: 'signed-in', codex: 'signed-in' }),
    disabledAgents: () => null,
    defaultAgent: () => 'claude',
    organize: vi.fn(async () => ({ organized: 1 })),
    now: () => clock,
    ...overrides
  }
  return createResearchWorkerService(deps)
}

beforeEach(async () => {
  for (const name of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'AI_AGENT', 'CODEX_THREAD_ID']) {
    vi.stubEnv(name, '')
  }
  parent = await realpath(await mkdtemp(join(tmpdir(), 'aster-workers-')))
  project = join(parent, 'proj')
  await mkdir(project, { recursive: true })
  await createExperiment(project, 'lora')
  root = { path: project, authorize: async (path) => path }
  clock = NOW
  launches = []
  sessions = new Map()
  let next = 0
  launchResult = (input) => ({
    ok: true,
    sessionId: `session-${String((next += 1))}`,
    agent: input.provider,
    model: null
  })
})

afterEach(async () => {
  forgetResearchAgentWorkerSessions()
  resetResearchRunEndEventsForTests()
  vi.unstubAllEnvs()
  await rm(parent, { recursive: true, force: true })
})

describe('the art director, started by the host', () => {
  it('starts it with no desktop: the agent asked in the figure record, so the host launches it and writes its address', async () => {
    const wanted = await ask('fig-teaser')
    const workers = service()

    await workers.scan()

    expect(launches).toHaveLength(1)
    const [launch] = launches
    expect(launch).toMatchObject({
      project,
      origin: 'research-worker:art-director',
      category: 'figures',
      // The Figure agent is Claude, so its reviewer is the other provider.
      provider: 'codex',
      skill: 'aster-figures'
    })
    expect(launch!.prompt('codex')).toContain('Be the art director for the figure fig-teaser')
    const critic = JSON.parse(await readFile(careful('fig-teaser.critic.json'), 'utf8'))
    expect(critic).toMatchObject({
      address: 'orca_session_id:session-1',
      agent: 'codex',
      served: wanted
    })
    const [row] = await readResearchWorkerLedger(project)
    expect(row).toMatchObject({
      kind: 'art-director',
      state: 'working',
      startedBy: 'agent',
      worktreeId: 'wt-1',
      label: 'Art director · fig-teaser',
      chat: { sessionId: 'session-1', provider: 'codex' }
    })
  })

  it('records it as a worker of the chat that asked, on the figure it reviews', async () => {
    await mkdir(join(project, '.aster', 'figures', '.careful'), { recursive: true })
    await writeFile(
      careful('fig-teaser.json'),
      JSON.stringify({
        version: 1,
        slug: 'fig-teaser',
        wantCritic: new Date(clock - 5_000).toISOString(),
        wantCriticBy: 'paper-chat-0001'
      })
    )
    const workers = service()

    await workers.scan()

    const [row] = await readResearchWorkerLedger(project)
    expect(row).toMatchObject({
      parentSessionId: 'paper-chat-0001',
      target: '.aster/figures/fig-teaser'
    })
    // Clients read the same from the list: the chat is a worker, shown under its parent.
    const [entry] = await workers.list({ project })
    expect(entry).toMatchObject({
      kind: 'art-director',
      startedBy: 'agent',
      chat: { sessionId: 'session-1' },
      parentSessionId: 'paper-chat-0001',
      target: '.aster/figures/fig-teaser'
    })
  })

  it('names no parent for an ask an older harness wrote, or one that names no valid chat', async () => {
    await mkdir(join(project, '.aster', 'figures', '.careful'), { recursive: true })
    const at = new Date(clock - 5_000).toISOString()
    await writeFile(careful('fig-a.json'), JSON.stringify({ version: 1, wantCritic: at }))
    await writeFile(
      careful('fig-b.json'),
      JSON.stringify({ version: 1, wantCritic: at, wantCriticBy: '../not a session' })
    )

    await service().scan()

    const rows = await readResearchWorkerLedger(project)
    expect(rows.map((row) => row.parentSessionId)).toEqual([null, null])
  })

  it('marks the art director’s chat as a worker that raises no phone push, a person’s worker not', async () => {
    await ask('fig-teaser')
    await service().scan()
    expect(isResearchAgentWorkerSession('session-1')).toBe(true)
    expect(isResearchAgentWorkerSession('paper-chat-0001')).toBe(false)

    // After a restart the host knows its workers again from the ledger it reads at start.
    forgetResearchAgentWorkerSessions()
    await updateResearchWorkerLedger(project, (rows) => [
      ...rows,
      {
        ...rows[0]!,
        id: 'person-row',
        kind: 'sample-judge',
        startedBy: 'person',
        chat: { sessionId: 'judge-session', provider: 'claude' }
      }
    ])
    forgetResearchAgentWorkerSessions()
    await service().list({ project })
    expect(isResearchAgentWorkerSession('session-1')).toBe(true)
    expect(isResearchAgentWorkerSession('judge-session')).toBe(false)
  })

  it('reads a row an older host wrote, which names no parent, as a worker still', async () => {
    const legacy = {
      id: 'legacy-1',
      kind: 'art-director',
      state: 'idle',
      worktreeId: 'wt-1',
      label: 'Art director · fig-a',
      startedAt: new Date(clock - 60_000).toISOString(),
      endedAt: null,
      startedBy: 'agent',
      chat: { sessionId: 'old-critic-0001', provider: 'claude' },
      detail: null,
      subject: 'art-director:.aster/figures/fig-a',
      served: null
    }
    await mkdir(join(project, '.aster', 'local'), { recursive: true })
    await writeFile(
      join(project, '.aster', 'local', 'workers.json'),
      JSON.stringify({ schemaVersion: 1, workers: [legacy] })
    )
    sessions.set('old-critic-0001', { state: 'idle', outcome: null })

    const [entry] = await service().list({ project })

    expect(entry).toMatchObject({
      chat: { sessionId: 'old-critic-0001' },
      startedBy: 'agent',
      parentSessionId: null,
      target: null
    })
  })

  it('starts one art director per ask: later passes find the critic file and start no second', async () => {
    await ask('fig-teaser')
    const workers = service()
    await workers.scan()
    await workers.scan()
    await workers.scan()
    expect(launches).toHaveLength(1)
  })

  it('starts a new one for a newer ask, because the first chat has ended', async () => {
    await ask('fig-teaser')
    const workers = service()
    await workers.scan()
    clock += 20 * 60_000
    await ask('fig-teaser', new Date(clock - 1_000).toISOString())
    await workers.scan()
    expect(launches).toHaveLength(2)
    expect(JSON.parse(await readFile(careful('fig-teaser.critic.json'), 'utf8')).address).toBe(
      'orca_session_id:session-2'
    )
  })

  it('leaves an ask that is older than an hour: its agent is gone', async () => {
    await ask('fig-teaser', new Date(clock - 61 * 60_000).toISOString())
    const workers = service()
    await workers.scan()
    expect(launches).toEqual([])
  })

  it('does not start a critic for a figure whose record asks for none', async () => {
    await mkdir(join(project, '.aster', 'figures', '.careful'), { recursive: true })
    await writeFile(careful('fig-a.json'), JSON.stringify({ version: 1, wantCritic: null }))
    const workers = service()
    await workers.scan()
    expect(launches).toEqual([])
  })

  it('says why in the record when no provider could start it, and does not try the same ask again', async () => {
    const wanted = await ask('fig-teaser')
    launchResult = () => ({
      ok: false,
      reason: 'the codex chain for figures is used up',
      providerError: true
    })
    const workers = service()

    await workers.scan()
    await workers.scan()

    // Both providers were tried once, for the one ask.
    expect(launches.map((launch) => launch.provider)).toEqual(['codex', 'claude'])
    const failure = JSON.parse(await readFile(careful('fig-teaser.critic-error.json'), 'utf8'))
    expect(failure.wantCritic).toBe(wanted)
    expect(failure.message).toContain('could not start')
    await expect(stat(careful('fig-teaser.critic.json'))).rejects.toThrow()
    const [row] = await readResearchWorkerLedger(project)
    expect(row).toMatchObject({ state: 'failed' })
    expect(row?.endedAt).not.toBeNull()
  })

  it('starts at most six art directors for a project in an hour, and tells the agent', async () => {
    const seeded = Array.from({ length: MAX_ART_DIRECTOR_STARTS_PER_HOUR }, (_, index) => ({
      id: `old-${String(index)}`,
      kind: 'art-director' as const,
      state: 'idle' as const,
      worktreeId: 'wt-1',
      label: 'Art director · other',
      startedAt: new Date(clock - 10 * 60_000).toISOString(),
      endedAt: null,
      startedBy: 'agent' as const,
      chat: { sessionId: `old-session-${String(index)}`, provider: 'codex' },
      detail: null,
      subject: `art-director:.aster/figures/other-${String(index)}`,
      served: 'x',
      parentSessionId: null,
      target: null
    }))
    await updateResearchWorkerLedger(
      project,
      () => seeded,
      () => clock
    )
    await ask('fig-teaser')
    const workers = service()

    await workers.scan()

    expect(launches).toEqual([])
    const failure = JSON.parse(await readFile(careful('fig-teaser.critic-error.json'), 'utf8'))
    expect(failure.message).toContain('already started 6 art directors')
  })

  it('looks at no figure on a project the host does not show', async () => {
    await ask('fig-teaser')
    const workers = service({ listProjects: async () => [] })
    await workers.scan()
    expect(launches).toEqual([])
  })
})

describe('what the workers are doing', () => {
  it('keeps the host busy while a worker works, and lists it with its state', async () => {
    await ask('fig-teaser')
    const workers = service()
    await workers.scan()
    expect(workers.keepsHostBusy()).toBe(true)

    sessions.set('session-1', { state: 'working', outcome: null })
    expect((await workers.list())[0]).toMatchObject({ kind: 'art-director', state: 'working' })

    sessions.set('session-1', { state: 'idle', outcome: 'success' })
    expect((await workers.list())[0]).toMatchObject({ state: 'idle', endedAt: null })
    expect(workers.keepsHostBusy()).toBe(false)
  })

  it('shows a worker whose chat is gone as done, and one whose last turn failed as failed', async () => {
    await ask('fig-a')
    await ask('fig-b')
    const workers = service()
    await workers.scan()
    sessions.set('session-1', { state: 'idle', outcome: 'failure' })
    // session-2 is not known to the host any more.
    const states = Object.fromEntries(
      (await workers.list()).map((entry) => [entry.chat?.sessionId, entry.state])
    )
    expect(states).toEqual({ 'session-1': 'failed', 'session-2': 'done' })
  })

  it('lists every worker with no ledger fields beyond the contract', async () => {
    await ask('fig-teaser')
    const workers = service()
    await workers.scan()
    expect(Object.keys((await workers.list())[0]!).toSorted()).toEqual(
      [
        'chat',
        'detail',
        'endedAt',
        'id',
        'kind',
        'label',
        'parentSessionId',
        'startedAt',
        'startedBy',
        'state',
        'target',
        'worktreeId'
      ].toSorted()
    )
  })
})

/** A pending `needsCode` proposal. */
async function proposeNeedingCode(title: string): Promise<string> {
  const result = await addProposal(project, {
    experiment: 'lora',
    title,
    rationale: 'Loss spikes in the first 200 steps.',
    command: 'python train.py --warmup 200',
    needsCode: true
  })
  const id: unknown = Reflect.get(Object(Reflect.get(Object(result), 'proposal')), 'id')
  if (typeof id !== 'string') {
    throw new Error('the proposal was not recorded')
  }
  return id
}

async function proposalsOf(): Promise<
  { id: string; handoff?: { sessionId: string | null } | null }[]
> {
  const listed: unknown = await listProposals(project, 'lora', { state: 'all' })
  const proposals: unknown = Reflect.get(Object(listed), 'proposals')
  return Array.isArray(proposals) ? proposals : []
}

describe('a person starts a worker', () => {
  async function approvedProposal(): Promise<string> {
    const id = await proposeNeedingCode('Add a warmup schedule')
    await decideProposal(project, {
      experiment: 'lora',
      id,
      decision: 'approved',
      note: null,
      by: 'user'
    })
    return id
  }

  it('implements an approved proposal as listed, and records the hand-off to the new chat', async () => {
    const id = await approvedProposal()
    const listed = await proposalAsListed(root, 'lora', id)
    const workers = service()

    const entries = await workers.startPerson({
      project: { project, worktreeId: 'wt-1' },
      target: { kind: 'implement', experiment: 'lora', proposal: id },
      expectedHash: researchContentHash(listed)
    })

    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      kind: 'implement',
      state: 'working',
      startedBy: 'person',
      chat: { sessionId: 'session-1' }
    })
    expect(launches[0]).toMatchObject({
      category: 'experiment-design',
      provider: 'claude',
      skill: 'aster-core'
    })
    const packet = launches[0]!.prompt('claude')
    expect(packet).toContain('Add a warmup schedule')
    expect(packet).toContain('/aster/research-harness/cli.mjs')
    const after = (await proposalsOf()).find((proposal) => proposal.id === id)
    expect(after?.handoff?.sessionId).toBe('session-1')
  })

  it('refuses a proposal that changed after the person read it, and starts nothing', async () => {
    const id = await approvedProposal()
    const staleHash = researchContentHash(await proposalAsListed(root, 'lora', id))
    // The agent's record moves on: a hand-off is appended after the person saw the proposal.
    await handoffProposal(project, { experiment: 'lora', id, sessionId: 'other', by: 'user' })
    const workers = service()

    await expect(
      workers.startPerson({
        project: { project, worktreeId: 'wt-1' },
        target: { kind: 'implement', experiment: 'lora', proposal: id },
        expectedHash: staleHash
      })
    ).rejects.toMatchObject({ code: RESEARCH_RECORD_CHANGED_CODE })
    expect(launches).toEqual([])
    expect(await readResearchWorkerLedger(project)).toEqual([])
  })

  it('refuses a proposal that is not approved or needs no code', async () => {
    const id = await proposeNeedingCode('Pending one')
    const workers = service()
    await expect(
      workers.startPerson({
        project: { project, worktreeId: 'wt-1' },
        target: { kind: 'implement', experiment: 'lora', proposal: id },
        expectedHash: undefined
      })
    ).rejects.toThrow(/only an approved proposal/)
    expect(launches).toEqual([])
  })

  it('does not start a second chat for a start that is already under way', async () => {
    const id = await approvedProposal()
    const workers = service()
    const input = {
      project: { project, worktreeId: 'wt-1' },
      target: { kind: 'implement' as const, experiment: 'lora', proposal: id },
      expectedHash: undefined
    }
    const first = await workers.startPerson(input)
    const second = await workers.startPerson(input)
    expect(launches).toHaveLength(1)
    expect(second[0]?.id).toBe(first[0]?.id)
  })

  it('starts the loop with the contract recorded as the objective note', async () => {
    const workers = service()
    const entries = await workers.startPerson({
      project: { project, worktreeId: 'wt-1' },
      target: {
        kind: 'loop',
        experiment: 'lora',
        objective: 'Raise val accuracy above 0.9',
        metric: 'acc',
        direction: 'maximize',
        maxRuns: 8,
        maxHours: 6,
        maxParallel: 2,
        gpuPolicy: 'Approved host: one GPU'
      },
      expectedHash: undefined
    })
    expect(entries[0]).toMatchObject({ kind: 'loop', state: 'working' })
    expect(launches[0]).toMatchObject({ category: 'orchestrate', skill: 'aster-research-loop' })
    const prompt = launches[0]!.prompt('claude')
    expect(prompt).toContain('acc, higher is better')
    expect(prompt).toContain('objective-1')
    const ledger = await readFile(
      join(project, '.aster', 'experiments', 'lora', 'loop.jsonl'),
      'utf8'
    )
    expect(ledger).toContain('"kind":"objective"')
    expect(ledger).toContain('"setBy":"user"')
  })

  it('refuses a loop that asks for more parallel runs than the form allows', async () => {
    const workers = service()
    await expect(
      workers.startPerson({
        project: { project, worktreeId: 'wt-1' },
        target: {
          kind: 'loop',
          experiment: 'lora',
          objective: 'o',
          metric: 'acc',
          direction: 'maximize',
          maxRuns: 8,
          maxHours: 6,
          maxParallel: 9,
          gpuPolicy: 'p'
        },
        expectedHash: undefined
      })
    ).rejects.toThrow(/at most 4/)
  })

  it('refuses to start any worker on a host that ships no research harness', async () => {
    const id = await approvedProposal()
    const workers = service({
      targets: {
        harnessCli: () => null,
        defaultAgent: () => 'claude',
        reviewerProvider: () => 'codex'
      }
    })
    await expect(
      workers.startPerson({
        project: { project, worktreeId: 'wt-1' },
        target: { kind: 'implement', experiment: 'lora', proposal: id },
        expectedHash: undefined
      })
    ).rejects.toThrow(/no research harness/)
  })
})

describe('organize at the end of a Run', () => {
  it('organizes a Run once when the host publishes its end, with the workspace the event names', async () => {
    const organize = vi.fn(async () => ({ organized: 1 }))
    const workers = service({ organize })
    workers.start()
    try {
      const { publishResearchRunEnd } = await import('./research-run-end-events')
      await publishResearchRunEnd({
        project,
        worktreeId: 'wt-1',
        experiment: 'lora',
        run: 'lora/run-1',
        state: 'succeeded',
        jobState: null,
        reason: null,
        source: 'manifest',
        endedAt: '2026-12-15T04:00:00.000Z'
      })
      await vi.waitFor(() => expect(organize).toHaveBeenCalledTimes(1))
      expect(organize).toHaveBeenCalledWith('wt-1', 'lora/run-1')
    } finally {
      workers.stop()
    }
    // Stopped: a later end reaches nobody.
    const seen: unknown[] = []
    onResearchRunEnd((event) => seen.push(event))
    expect(organize).toHaveBeenCalledTimes(1)
  })
})
