import '../unused-default-rpc-methods.test-fixture'
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type * as RepoWorktrees from '../../../repo-worktrees'
import {
  changeGraph,
  defineGraph,
  graphPaths,
  openAttempt
} from '../../../../research-harness/research-graph-records.mjs'
import { createExperiment } from '../../../../research-harness/research-project.mjs'
import type { Repo } from '../../../../shared/repo-types'
import { RESEARCH_RECORD_CHANGED_CODE } from '../../../../shared/research/research-inbox'
import { invalidateAuthorizedRootsCache } from '../../../ipc/registered-worktree-roots-cache'
import {
  graphNodeAsBound,
  researchContentHash
} from '../../../research/attention/research-decision-binding'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcDispatchStreamingOptions } from '../dispatcher-stream-options'
import { RpcDispatcher } from '../dispatcher'
import { RESEARCH_GRAPH_METHODS } from './research-graph'

// Why: a human node is the person's gate (docs/ASTER-MAC-OFF.md D7). An agent's `aster` CLI on the
// server that runs the graph must not pass it, by workspace or by project path.

vi.mock('../../../repo-worktrees', async () => ({
  ...(await vi.importActual<typeof RepoWorktrees>('../../../repo-worktrees')),
  listRepoWorktreeGraph: vi.fn(async () => [])
}))

const PAIRED_PHONE: RpcDispatchStreamingOptions = {
  caller: { kind: 'paired-device', deviceId: 'phone-1' },
  callerScope: { kind: 'runtime-paired', grants: [], phoneAccess: true }
}
/** This host's own desktop window, over IPC. */
const DESKTOP: RpcDispatchStreamingOptions = { caller: { kind: 'desktop' } }
/** An agent's `aster` CLI on this server: the runtime socket names no client. */
const AGENT_CLI: RpcDispatchStreamingOptions = {}
/** A transport that declares a client it cannot name: no identity at all. */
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
  const store = {
    getRepos: () => [repo],
    getProjectGroups: () => [],
    getFolderWorkspaces: () => [],
    getSettings: () => ({})
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: graph methods use only the worktree lookup and the store's roots.
  return {
    getRuntimeId: () => 'server-runtime',
    requireStore: () => store,
    resolveRuntimeFileTarget: async (selector: string) => {
      if (selector !== 'id:wt-1') {
        throw new Error('Worktree not found.')
      }
      return { worktree: { path: project }, executionHostId: 'local' }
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

const graphFile = (id: string) => readFile(graphPaths(project, id).file, 'utf8')

/** A graph whose human node `approve` waits on the person, and one whose `train` failed. */
async function defineGraphs(): Promise<void> {
  await defineGraph(project, {
    name: 'Gate',
    experiment: 'main',
    nodes: [
      { id: 'approve', kind: 'run', human: true, prompt: 'Approve 8 GPUs for 12 h?' },
      { id: 'big', kind: 'run', dependsOn: ['approve'], gpu: 8, run: { command: 'python big.py' } }
    ]
  })
  await changeGraph(project, 'gate', (record, now) =>
    openAttempt(record, 'approve', { lane: 'person' }, now)
  )
  await defineGraph(project, {
    name: 'Fail',
    experiment: 'main',
    nodes: [{ id: 'train', kind: 'run', run: { command: 'python train.py' } }]
  })
  await changeGraph(project, 'fail', (record, now) => {
    openAttempt(record, 'train', { lane: 'manual' }, now)
    record.nodes[0].attempts[0].settledAt = now.toISOString()
    record.nodes[0].attempts[0].outcome = 'failed'
  })
}

const listedGraphs = z.object({
  graphs: z.array(
    z.object({
      nodes: z.array(z.looseObject({ id: z.string(), stuckSeconds: z.number().nullable() }))
    })
  )
})

const storedGraph = z.object({
  nodes: z.array(
    z.object({
      attempts: z.array(
        z.looseObject({ outcome: z.string().optional(), by: z.string().optional() })
      )
    })
  )
})

const lastAttempt = async (id: string) =>
  storedGraph.parse(JSON.parse(await graphFile(id))).nodes[0]?.attempts.at(-1)

/** The hash the inbox gives the `approve` node, from the node exactly as the list shows it. */
async function gateNodeHash(): Promise<string> {
  const listed = await call('researchGraph.list', { worktree: 'id:wt-1', id: 'gate' }, DESKTOP)
  if (!listed.ok) {
    throw new Error('graph list failed')
  }
  const node = listedGraphs
    .parse(listed.result)
    .graphs[0]?.nodes.find((item) => item.id === 'approve')
  if (!node) {
    throw new Error('no approve node')
  }
  return researchContentHash(graphNodeAsBound(node))
}

beforeAll(async () => {
  parent = await realpath(await mkdtemp(join(tmpdir(), 'aster-graph-rpc-')))
  project = join(parent, 'project')
  await mkdir(project)
  await createExperiment(project, 'Main')
  await defineGraphs()
  dispatcher = new RpcDispatcher({ runtime: fakeServerRuntime(), methods: RESEARCH_GRAPH_METHODS })
}, 60_000)

afterAll(async () => {
  await rm(parent, { recursive: true, force: true })
})

beforeEach(() => {
  invalidateAuthorizedRootsCache()
})

describe('a research graph’s human decisions on the host that runs it', () => {
  it('refuses Approve, Retry and a gate settle from the server’s own CLI or a nameless caller', async () => {
    const gate = await graphFile('gate')
    const fail = await graphFile('fail')
    const attempts: [string, Record<string, unknown>][] = [
      ['researchGraph.decide', { id: 'gate', node: 'approve', decision: 'approved', note: null }],
      ['researchGraph.retry', { id: 'fail', node: 'train' }],
      // The agent's own settle must not pass the gate either.
      ['researchGraph.settle', { id: 'gate', node: 'approve', outcome: 'accepted', reason: null }]
    ]
    for (const [method, params] of attempts) {
      for (const target of [{ project }, { cwd: project }, { worktree: 'id:wt-1' }]) {
        for (const caller of [AGENT_CLI, NAMELESS]) {
          const response = await call(method, { ...params, ...target }, caller)
          expect(response, `${method} ${JSON.stringify(target)}`).toMatchObject({
            ok: false,
            error: { message: expect.stringContaining('the person’s decision') }
          })
        }
      }
    }
    expect(await graphFile('gate')).toBe(gate)
    expect(await graphFile('fail')).toBe(fail)
  })

  it('refuses a decision bound to a node that changed since the person saw it', async () => {
    const gate = await graphFile('gate')
    const response = await call(
      'researchGraph.decide',
      {
        worktree: 'id:wt-1',
        id: 'gate',
        node: 'approve',
        decision: 'approved',
        note: null,
        expectedHash: '0'.repeat(32)
      },
      PAIRED_PHONE
    )
    expect(response).toMatchObject({ ok: false, error: { code: RESEARCH_RECORD_CHANGED_CODE } })
    expect(await graphFile('gate')).toBe(gate)
  })

  it('takes the person’s Approve from a paired phone, bound to the node as listed', async () => {
    const response = await call(
      'researchGraph.decide',
      {
        worktree: 'id:wt-1',
        id: 'gate',
        node: 'approve',
        decision: 'approved',
        note: 'Go.',
        expectedHash: await gateNodeHash()
      },
      PAIRED_PHONE
    )
    expect(response).toMatchObject({ ok: true })
    expect(await lastAttempt('gate')).toMatchObject({
      outcome: 'accepted',
      by: 'user',
      decision: 'approved'
    })
  })

  it('takes Retry from this host’s desktop window', async () => {
    const response = await call(
      'researchGraph.retry',
      { worktree: 'id:wt-1', id: 'fail', node: 'train' },
      DESKTOP
    )
    expect(response).toMatchObject({ ok: true })
    expect(JSON.parse(await graphFile('fail'))).toMatchObject({
      nodes: [{ id: 'train', reoffer: { by: 'user' } }]
    })
  })

  it('records an agent’s cancel as the agent’s, even when it names no chat', async () => {
    // The retried node is running again, so cancelling the graph closes its attempt.
    await changeGraph(project, 'fail', (record, now) =>
      openAttempt(record, 'train', { lane: 'manual' }, now)
    )
    const response = await call(
      'researchGraph.cancel',
      { project, id: 'fail', reason: null },
      AGENT_CLI
    )
    expect(response).toMatchObject({ ok: true })
    expect(await lastAttempt('fail')).toMatchObject({ outcome: 'cancelled', by: 'agent' })
  })
})
