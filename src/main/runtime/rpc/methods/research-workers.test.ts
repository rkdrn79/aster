import '../unused-default-rpc-methods.test-fixture'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as RepoWorktrees from '../../../repo-worktrees'
import type * as HostWorkerLaunch from '../../../research/workers/research-host-worker-launch'
import { addProposal, decideProposal } from '../../../../research-harness/research-proposals.mjs'
import { createExperiment } from '../../../../research-harness/research-project.mjs'
import type { Repo } from '../../../../shared/repo-types'
import { RESEARCH_RECORD_CHANGED_CODE } from '../../../../shared/research/research-inbox'
import { invalidateAuthorizedRootsCache } from '../../../ipc/registered-worktree-roots-cache'
import {
  proposalAsListed,
  researchContentHash
} from '../../../research/attention/research-decision-binding'
import type { HostWorkerLaunchInput } from '../../../research/workers/research-host-worker-launch'
import {
  startResearchWorkerService,
  stopResearchWorkerServiceForTests
} from '../../../research/workers/research-worker-host'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcDispatchStreamingOptions } from '../dispatcher-stream-options'
import { RpcDispatcher } from '../dispatcher'
import { RESEARCH_GPU_METHODS } from './research-gpu'
import { RESEARCH_WORKERS_RPC_METHODS } from './research-workers'

// Why: starting a worker begins an agent's work on the person's behalf, and releasing or cancelling
// a held job starts or ends a job on their GPUs. Both are the person's, like every decision
// (docs/ASTER-MAC-OFF.md D7): refused from the server's own CLI, where agents run, and from a
// caller with no identity; accepted from this host's desktop and a paired phone.

vi.mock('../../../repo-worktrees', async () => ({
  ...(await vi.importActual<typeof RepoWorktrees>('../../../repo-worktrees')),
  listRepoWorktreeGraph: vi.fn(async () => [])
}))

const launches: HostWorkerLaunchInput[] = []
vi.mock('../../../research/workers/research-host-worker-launch', async (importOriginal) => ({
  ...(await importOriginal<typeof HostWorkerLaunch>()),
  createHostWorkerLauncher: () => ({
    launch: async (input: HostWorkerLaunchInput) => {
      launches.push(input)
      return {
        ok: true,
        sessionId: `session-${String(launches.length)}`,
        agent: input.provider,
        model: null
      }
    },
    checkSession: () => ({ state: 'working', outcome: null })
  })
}))

const released: { action: string; jobId: string; expectedHash?: string }[] = []
vi.mock('../../../research/research-gpu-held-actions', () => ({
  actOnHeldResearchGpuJob: async (
    action: string,
    params: { jobId: string; expectedHash?: string }
  ) => {
    released.push({ action, ...params })
    return { jobId: params.jobId, action, message: 'ok' }
  }
}))

const PAIRED_PHONE: RpcDispatchStreamingOptions = {
  caller: { kind: 'paired-device', deviceId: 'phone-1' },
  callerScope: { kind: 'runtime-paired', grants: [], phoneAccess: true }
}
const DESKTOP: RpcDispatchStreamingOptions = { caller: { kind: 'desktop' } }
/** An agent's `aster` CLI on this server: the runtime socket names no client. */
const AGENT_CLI: RpcDispatchStreamingOptions = {}
const NAMELESS: RpcDispatchStreamingOptions = { clientKind: 'runtime' }

let parent: string
let project: string
let dispatcher: RpcDispatcher

function fakeServerRuntime(): OrcaRuntimeService {
  const repo: Repo = {
    id: 'repo-1',
    path: project,
    displayName: 'project',
    badgeColor: '#000000',
    addedAt: 1,
    kind: 'git'
  }
  const worktree = { id: 'wt-1', path: project }
  const store = {
    getRepos: () => [repo],
    getProjectGroups: () => [],
    getFolderWorkspaces: () => [],
    getSettings: () => ({ defaultTuiAgent: 'claude' })
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the worker methods use only the lookups below.
  return {
    getRuntimeId: () => 'server-runtime',
    requireStore: () => store,
    listVisibleRepos: () => [repo],
    listManagedWorktrees: async () => ({ worktrees: [worktree], totalCount: 1, truncated: false }),
    getAccountsSnapshot: () => {
      throw new Error('no accounts here')
    },
    resolveRuntimeFileTarget: async (selector: string) => {
      if (selector !== 'id:wt-1' && selector !== `path:${project}`) {
        throw new Error('Worktree not found.')
      }
      return { worktree, executionHostId: 'local' }
    }
  } as unknown as OrcaRuntimeService
}

function call(
  method: string,
  params: Record<string, unknown>,
  options: RpcDispatchStreamingOptions
) {
  return dispatcher.dispatch({ id: method, authToken: 'token', method, params }, options)
}

async function approvedProposalId(): Promise<string> {
  const added = await addProposal(project, {
    experiment: 'lora',
    title: 'Add a warmup schedule',
    rationale: 'Loss spikes early.',
    command: 'python train.py',
    needsCode: true
  })
  const id: unknown = Reflect.get(Object(Reflect.get(Object(added), 'proposal')), 'id')
  if (typeof id !== 'string') {
    throw new Error('no proposal')
  }
  await decideProposal(project, {
    experiment: 'lora',
    id,
    decision: 'approved',
    note: null,
    by: 'user'
  })
  return id
}

beforeAll(async () => {
  for (const name of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'AI_AGENT', 'CODEX_THREAD_ID']) {
    vi.stubEnv(name, '')
  }
  parent = await realpath(await mkdtemp(join(tmpdir(), 'aster-workers-rpc-')))
  project = join(parent, 'project')
  await mkdir(project)
  await createExperiment(project, 'lora')
  const runtime = fakeServerRuntime()
  startResearchWorkerService({
    getRuntime: () => runtime,
    harnessCli: () => '/aster/research-harness/cli.mjs'
  })
  dispatcher = new RpcDispatcher({
    runtime,
    methods: [...RESEARCH_WORKERS_RPC_METHODS, ...RESEARCH_GPU_METHODS]
  })
}, 60_000)

afterAll(async () => {
  stopResearchWorkerServiceForTests()
  vi.unstubAllEnvs()
  await rm(parent, { recursive: true, force: true })
})

beforeEach(() => {
  invalidateAuthorizedRootsCache()
  launches.length = 0
  released.length = 0
})

describe('researchWorkers.start', () => {
  const implement = (proposal: string, extra: Record<string, unknown> = {}) => ({
    worktree: 'id:wt-1',
    target: { kind: 'implement', experiment: 'lora', proposal },
    ...extra
  })

  it('refuses the server’s own CLI and a nameless caller, and starts nothing', async () => {
    const id = await approvedProposalId()
    for (const caller of [AGENT_CLI, NAMELESS]) {
      const response = await call('researchWorkers.start', implement(id), caller)
      expect(response).toMatchObject({
        ok: false,
        error: { message: expect.stringContaining('the person’s decision') }
      })
    }
    expect(launches).toEqual([])
  })

  it('refuses a proposal that changed after the phone listed it, and starts nothing', async () => {
    const id = await approvedProposalId()
    const response = await call(
      'researchWorkers.start',
      implement(id, { expectedHash: '0'.repeat(32) }),
      PAIRED_PHONE
    )
    expect(response).toMatchObject({ ok: false, error: { code: RESEARCH_RECORD_CHANGED_CODE } })
    expect(launches).toEqual([])
  })

  it('starts the worker for a paired phone, bound to the proposal as listed, and lists it to anyone', async () => {
    const id = await approvedProposalId()
    const root = { path: project, authorize: async (path: string) => path }
    const hash = researchContentHash(await proposalAsListed(root, 'lora', id))

    const started = await call(
      'researchWorkers.start',
      implement(id, { expectedHash: hash }),
      PAIRED_PHONE
    )

    expect(started).toMatchObject({
      ok: true,
      result: { workers: [{ kind: 'implement', startedBy: 'person', state: 'working' }] }
    })
    expect(launches).toHaveLength(1)
    // Reading the list is not a decision: an agent on the server may.
    const listed = await call('researchWorkers.list', { worktree: 'id:wt-1' }, AGENT_CLI)
    expect(listed).toMatchObject({ ok: true, result: { workers: [{ kind: 'implement' }] } })
  })

  it('starts the worker for this host’s desktop window', async () => {
    const id = await approvedProposalId()
    expect(await call('researchWorkers.start', implement(id), DESKTOP)).toMatchObject({ ok: true })
  })
})

describe('researchGpu.release and researchGpu.cancelHeld', () => {
  const held = { jobId: '4471', expectedHash: 'a'.repeat(32) }

  it('refuses the server’s own CLI and a nameless caller', async () => {
    for (const method of ['researchGpu.release', 'researchGpu.cancelHeld']) {
      for (const caller of [AGENT_CLI, NAMELESS]) {
        const response = await call(method, held, caller)
        expect(response, method).toMatchObject({
          ok: false,
          error: { message: expect.stringContaining('the person’s decision') }
        })
      }
    }
    expect(released).toEqual([])
  })

  it('acts for a paired phone or this host’s desktop, with the hash the phone saw', async () => {
    expect(await call('researchGpu.release', held, PAIRED_PHONE)).toMatchObject({ ok: true })
    expect(await call('researchGpu.cancelHeld', { jobId: '4472' }, DESKTOP)).toMatchObject({
      ok: true
    })
    expect(released).toEqual([
      { action: 'release', jobId: '4471', expectedHash: 'a'.repeat(32) },
      { action: 'cancel', jobId: '4472' }
    ])
  })

  it('refuses a job id that is not a SLURM job id, so nothing odd reaches the shell', async () => {
    const response = await call('researchGpu.release', { jobId: '1; rm -rf ~' }, PAIRED_PHONE)
    expect(response).toMatchObject({ ok: false })
    expect(released).toEqual([])
  })
})
