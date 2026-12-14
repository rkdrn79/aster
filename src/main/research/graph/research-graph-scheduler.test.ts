import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createExperiment } from '../../../research-harness/research-project.mjs'
import {
  changeGraph,
  decideNode,
  defineGraph,
  handoffPath,
  readGraph,
  repairNode,
  updateGraph
} from '../../../research-harness/research-graph-records.mjs'
import { graphView } from '../../../research-harness/research-graph-state.mjs'
import type { CriterionResult } from '../../../research-harness/research-graph-verify.mjs'
import {
  emptyResearchGraphScheduleDocument,
  type ResearchGraphScheduleDocument
} from '../../../shared/research/research-graph-schedule'
import type { ResearchWatchOwner } from '../../../shared/research/research-run-watch'
import type {
  GraphAgentCheck,
  GraphAgentLaunch,
  GraphAgentLaunchInput,
  GraphRunCheck
} from './research-graph-advance'
import {
  createResearchGraphScheduler,
  type ResearchGraphScheduler
} from './research-graph-scheduler'

const PROMPT = 'TASK: t. DELIVERABLE: d. SCOPE: s. VERIFY: v. STOP WHEN: done.'
const OWNER: ResearchWatchOwner = {
  terminalHandle: null,
  paneKey: null,
  agentSessionId: 'hub-chat-1'
}
const START = new Date('2026-12-14T10:00:00.000Z')

/** Fake workers: each launch is a chat that works until the test finishes or fails it. */
class FakeAgents {
  launches: (GraphAgentLaunchInput & { sessionId: string; task: string })[] = []
  sessions = new Map<string, GraphAgentCheck>()
  refuseNext: string[] = []

  launch = async (input: GraphAgentLaunchInput): Promise<GraphAgentLaunch> => {
    const refusal = this.refuseNext.shift()
    if (refusal) {
      return { ok: false, reason: refusal, providerError: true }
    }
    const sessionId = input.sessionId
    this.launches.push({ ...input, sessionId, task: input.prompt(input.provider) })
    this.sessions.set(sessionId, { state: 'working', outcome: null })
    return { ok: true, sessionId, agent: input.provider, model: `model-${input.routeAttempt}` }
  }

  check = async (sessionId: string): Promise<GraphAgentCheck> =>
    this.sessions.get(sessionId) ?? { state: 'missing', outcome: null }

  sessionOf(nodeId: string): string {
    const launch = this.launches.toReversed().find((item) => item.nodeId === nodeId)
    if (!launch) {
      throw new Error(`no launch for ${nodeId}`)
    }
    return launch.sessionId
  }

  async finish(
    project: string,
    graphId: string,
    nodeId: string,
    text = 'STATUS: done\nmade it'
  ): Promise<void> {
    const file = handoffPath(project, graphId, nodeId)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, text)
    this.sessions.set(this.sessionOf(nodeId), { state: 'idle', outcome: 'success' })
  }
}

/** A fake SLURM: Runs the test ends by hand, and free GPUs per server. */
class FakeCluster {
  runs = new Map<string, GraphRunCheck['state']>()
  launched: string[] = []
  free = new Map<string, number | null>([['', 8]])

  launch = async (input: { node: { id: string; run?: { experiment: string } }; runId: string }) => {
    const ref = `${input.node.run?.experiment}/${input.runId}`
    this.launched.push(ref)
    this.runs.set(ref, 'running')
    return { state: 'launched' as const, pid: 4242 }
  }

  check = async (input: { ref: string }): Promise<GraphRunCheck> => ({
    state: this.runs.get(input.ref) ?? 'missing',
    progressAt: null,
    reason: this.runs.get(input.ref) === 'failed' ? 'exit 1' : null
  })

  end(node: string, state: GraphRunCheck['state'] = 'succeeded'): void {
    const ref = [...this.runs.keys()]
      .toReversed()
      .find((key) => key.split('/')[1].startsWith(`${node}-`))
    this.runs.set(ref!, state)
  }
}

let project = ''
let now = START
let document: ResearchGraphScheduleDocument
let agents: FakeAgents
let cluster: FakeCluster
let wakes: { owner: ResearchWatchOwner; operationId: string; text: string }[]
let notices: string[]
let criteria: Map<string, CriterionResult['status']>
let scopes: Map<string, string[]>

function minutes(count: number): void {
  now = new Date(now.getTime() + count * 60_000)
}

function scheduler(): ResearchGraphScheduler {
  return createResearchGraphScheduler({
    now: () => now,
    store: {
      read: async () => structuredClone(document),
      update: async (mutate) => {
        document = mutate(structuredClone(document))
        return document
      }
    },
    advance: {
      readGraph,
      updateGraph: (target, id, change) => updateGraph(target, id, change, { now }),
      launchRun: cluster.launch,
      checkRun: cluster.check,
      launchAgent: agents.launch,
      checkAgent: agents.check,
      readText: async (file) => {
        const { readFile } = await import('node:fs/promises')
        return readFile(file, 'utf8').catch(() => null)
      },
      checkCriteria: async (_project, ids) =>
        ids.map((id) => ({
          id,
          status: criteria.get(id) ?? 'unobserved',
          reasons: [],
          text: id,
          values: []
        })),
      setScope: async (sessionId, scope) => {
        scopes.set(sessionId, scope.writeScope)
      },
      clearScope: async (sessionId) => {
        scopes.delete(sessionId)
      }
    },
    gpuStatus: async (server) => cluster.free.get(server ?? '') ?? null,
    agentSlots: () => 3,
    wake: () => ({
      mode: 'batch',
      deliver: async (owner, operationId, text) => {
        wakes.push({ owner, operationId, text })
        return { state: 'delivered', detail: 'sent' }
      },
      notify: async (title, body) => {
        notices.push(`${title}: ${body}`)
      }
    })
  })
}

async function define(raw: object): Promise<ResearchGraphScheduler> {
  const record = await defineGraph(project, raw, {
    now,
    owner: {
      provider: 'claude-code',
      sessionId: OWNER.agentSessionId,
      terminalHandle: null,
      paneKey: null
    }
  })
  const graphs = scheduler()
  await graphs.track({ project, graphId: record.id, owner: OWNER })
  return graphs
}

async function states(id: string): Promise<Record<string, string>> {
  const view = graphView(await readGraph(project, id), now)
  return Object.fromEntries(view.nodes.map((node) => [node.id, node.state]))
}

function agentNode(id: string, extra: object = {}): object {
  return { id, kind: 'analysis', prompt: PROMPT, ...extra }
}

const DIAMOND = {
  name: 'Diamond',
  experiment: 'main',
  nodes: [
    { id: 'train', kind: 'run', gpu: 1, run: { command: 'python train.py' } },
    agentNode('plot', { kind: 'figure', dependsOn: ['train'], writeScope: ['figures/'] }),
    agentNode('stats', { dependsOn: ['train'], writeScope: ['analysis/'] }),
    agentNode('write', { kind: 'write', dependsOn: ['plot', 'stats'], writeScope: ['paper/'] }),
    { id: 'check', kind: 'verify', dependsOn: ['write'], criteria: ['claim-1', 'claim-2'] }
  ]
}

beforeEach(async () => {
  project = await mkdtemp(path.join(os.tmpdir(), 'aster-graph-scheduler-'))
  await createExperiment(project, 'Main')
  now = START
  document = emptyResearchGraphScheduleDocument()
  agents = new FakeAgents()
  cluster = new FakeCluster()
  wakes = []
  notices = []
  criteria = new Map()
  scopes = new Map()
})

afterEach(async () => {
  await rm(project, { recursive: true, force: true })
})

describe('research graph scheduler', () => {
  it('writes nothing on a host with no graphs', async () => {
    const before = document
    await scheduler().pass()
    expect(document).toBe(before)
  })

  it('runs a diamond graph to a verified end, with no call from the model', async () => {
    const graphs = await define(DIAMOND)
    await graphs.pass()
    expect(cluster.launched).toEqual([expect.stringMatching(/^main\/train-[0-9a-f]{6}-1$/)])
    cluster.end('train')
    minutes(1)
    await graphs.pass()
    expect(agents.launches.map((item) => [item.nodeId, item.category])).toEqual([
      ['plot', 'figures'],
      ['stats', 'analysis']
    ])
    expect(agents.launches[0].task).toMatch(/^\/aster-figures\n/)
    expect(scopes.get(agents.sessionOf('stats'))).toEqual(['analysis/'])
    await agents.finish(project, 'diamond', 'plot')
    await agents.finish(project, 'diamond', 'stats')
    minutes(1)
    await graphs.pass()
    expect(scopes.size).toBe(1)
    expect(agents.launches.at(-1)?.nodeId).toBe('write')
    await agents.finish(project, 'diamond', 'write')
    criteria.set('claim-1', 'met').set('claim-2', 'unmet')
    minutes(1)
    await graphs.pass()
    // Deterministic first: only the met criterion goes to the prose reviewer, on the other provider.
    const review = agents.launches.at(-1)!
    expect([review.nodeId, review.category, review.provider]).toEqual([
      'check',
      'review-cross',
      'codex'
    ])
    expect(review.task).toContain('- claim-1:')
    expect(review.task).not.toContain('- claim-2:')
    const token = /#([0-9a-f]{6}):/.exec(review.task)![1]
    await agents.finish(
      project,
      'diamond',
      'check',
      `STATUS: done\nCRITERION claim-1 #${token}: met — consistent`
    )
    minutes(1)
    await graphs.pass()
    const view = graphView(await readGraph(project, 'diamond'), now)
    expect(view.state).toBe('done')
    expect(view.verdict).toBe('unverified')
    expect(view.verdictReasons).toEqual(['criteria_unmet:claim-2'])
    expect(wakes.at(-1)?.text).toContain('graph done · verdict unverified (criteria_unmet:claim-2)')
    expect(document.schedules[0].state).toBe('ended')
  })

  it('wakes the chat on a failure, then runs the repair the agent adds', async () => {
    const graphs = await define(DIAMOND)
    await graphs.pass()
    cluster.end('train')
    await graphs.pass()
    await agents.finish(project, 'diamond', 'stats', 'STATUS: failed — NaN loss in seed 2')
    await graphs.pass()
    expect(wakes).toHaveLength(1)
    expect(wakes[0].owner).toEqual(OWNER)
    expect(wakes[0].text).toContain(
      'stats failed: NaN loss in seed 2. 2 repairs left: aster research graph repair diamond --node stats'
    )
    await changeGraph(project, 'diamond', (record) =>
      repairNode(
        record,
        'stats',
        [agentNode('stats-fix', { dependsOn: ['train'], writeScope: ['analysis/'] })],
        { by: 'agent' },
        now
      )
    )
    await graphs.pass()
    expect(agents.launches.at(-1)?.nodeId).toBe('stats-fix')
    await agents.finish(project, 'diamond', 'stats-fix')
    await agents.finish(project, 'diamond', 'plot')
    await graphs.pass()
    expect(await states('diamond')).toMatchObject({
      stats: 'repaired',
      'stats-fix': 'accepted',
      write: 'running'
    })
  })

  it('opens a card for a human node and starts what waits on it once the person approves', async () => {
    const graphs = await define({
      name: 'Gate',
      experiment: 'main',
      nodes: [
        { id: 'approve', kind: 'run', human: true, prompt: 'Approve 8 GPUs for 12 h?' },
        {
          id: 'big',
          kind: 'run',
          dependsOn: ['approve'],
          gpu: 8,
          run: { command: 'python big.py' }
        }
      ]
    })
    await graphs.pass()
    expect(await states('gate')).toEqual({ approve: 'waiting_person', big: 'pending' })
    expect(wakes).toHaveLength(0)
    await changeGraph(project, 'gate', (record) =>
      decideNode(record, 'approve', { decision: 'approved', note: null, by: 'user' }, now)
    )
    await graphs.pass()
    expect(cluster.launched).toEqual([expect.stringMatching(/^main\/big-/)])
  })

  it('counts GPU slots per server and starts the rest as GPUs free up', async () => {
    cluster.free.set('beta', 2)
    const runNode = (id: string) => ({
      id,
      kind: 'run',
      gpu: 1,
      server: 'beta',
      run: { command: 'x', time: '1h' }
    })
    const graphs = await define({
      name: 'Sweep',
      experiment: 'main',
      nodes: ['s1', 's2', 's3'].map(runNode)
    })
    await graphs.pass()
    expect(cluster.launched).toHaveLength(2)
    expect(await states('sweep')).toMatchObject({ s3: 'ready' })
    cluster.end('s1')
    cluster.free.set('beta', 1)
    await graphs.pass()
    expect(cluster.launched).toHaveLength(3)
  })

  it('caps agents at three on the host and walks the model chain on a provider refusal', async () => {
    agents.refuseNext.push('429 overloaded')
    const graphs = await define({
      name: 'Wide',
      nodes: ['a', 'b', 'c', 'd'].map((id) => agentNode(id, { writeScope: [`${id}/`] }))
    })
    await graphs.pass()
    expect(agents.launches.map((item) => [item.nodeId, item.routeAttempt])).toEqual([
      ['a', 1],
      ['b', 0],
      ['c', 0]
    ])
    expect(await states('wide')).toMatchObject({ d: 'ready' })
  })

  it('resumes after a restart without starting open nodes twice', async () => {
    const first = await define(DIAMOND)
    await first.pass()
    cluster.end('train')
    await first.pass()
    expect(agents.launches).toHaveLength(2)
    const restarted = scheduler()
    minutes(2)
    await restarted.pass()
    expect(agents.launches).toHaveLength(2)
    await agents.finish(project, 'diamond', 'plot')
    await agents.finish(project, 'diamond', 'stats')
    await restarted.pass()
    expect(agents.launches.at(-1)?.nodeId).toBe('write')
  })

  it('flags a node open for over an hour as stuck, once', async () => {
    const graphs = await define({ name: 'Slow', nodes: [agentNode('a')] })
    await graphs.pass()
    minutes(61)
    await graphs.pass()
    expect(wakes).toHaveLength(1)
    expect(wakes[0].text).toContain(
      `a has made no progress for 1h 1m: its worker chat is ${agents.sessionOf('a')}`
    )
    minutes(5)
    await graphs.pass()
    expect(wakes).toHaveLength(1)
  })

  it('batches node completions into one wake-up after the window, never one per node', async () => {
    const graphs = await define({
      name: 'Batch',
      nodes: ['a', 'b', 'c']
        .map((id) => agentNode(id, { writeScope: [`${id}/`] }))
        .concat([agentNode('d', { dependsOn: ['a', 'b', 'c'] })])
    })
    await graphs.pass()
    for (const id of ['a', 'b', 'c']) {
      await agents.finish(project, 'batch', id)
    }
    await graphs.pass()
    expect(wakes).toHaveLength(0)
    expect(document.schedules[0].pending.map((item) => item.kind)).toEqual([
      'node_done',
      'node_done',
      'node_done'
    ])
    minutes(4)
    await graphs.pass()
    expect(wakes).toHaveLength(1)
    expect(wakes[0].text.match(/ done$/gm)).toHaveLength(3)
    expect(wakes[0].text).toContain('[Aster research graph] 3 updates:')
    expect(document.schedules[0].pending).toEqual([])
  })
})
