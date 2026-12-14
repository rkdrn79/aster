import { describe, expect, it } from 'vitest'
import type {
  GraphNodeView,
  GraphView
} from '../../../../../research-harness/research-graph-state.mjs'
import { graphCards } from './research-chat-card-graph-sources'

function node(id: string, extra: Partial<GraphNodeView> = {}): GraphNodeView {
  return {
    id,
    label: null,
    kind: 'analysis',
    category: 'analysis',
    state: 'pending',
    human: false,
    gpu: 0,
    server: null,
    dependsOn: [],
    writeScope: [],
    origin: 'define',
    layer: 0,
    critical: false,
    stuckSeconds: null,
    attempts: 0,
    reason: null,
    startedAt: null,
    settledAt: null,
    workerSessionId: null,
    workerAgent: null,
    workerSessionIds: [],
    run: null,
    criteria: null,
    prompt: 'TASK: t',
    ...extra
  }
}

function graph(extra: Partial<GraphView> = {}): GraphView {
  return {
    schema: 'aster_graph/v1',
    id: 'ablate',
    name: 'Ablate',
    goal: '',
    state: 'running',
    verdict: 'unverified',
    verdictReasons: [],
    owner: 'chat-1',
    createdAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T11:00:00.000Z',
    cancelledAt: null,
    revision: 4,
    counts: { total: 2, done: 0, running: 0, waitingPerson: 1, ready: 0, failed: 0, cancelled: 0 },
    lint: [],
    repairsLeft: {},
    extendsLeft: 2,
    topology: { layers: [['gate'], ['big']], criticalPath: ['gate', 'big'], bottlenecks: [] },
    nodes: [
      node('gate', {
        kind: 'run',
        human: true,
        state: 'waiting_person',
        attempts: 1,
        startedAt: '2026-12-14T10:05:00.000Z'
      }),
      node('big', { kind: 'run', dependsOn: ['gate'] })
    ],
    ...extra
  }
}

const HERE = { sessionId: 'chat-1', openSessionIds: new Set(['chat-1']), adoptsOrphans: false }

describe('graph cards', () => {
  it('gives the defining chat a summary and a decision card for each human node waiting', () => {
    expect(graphCards([graph()], HERE).map((card) => [card.id, card.kind])).toEqual([
      ['graph:ablate:active', 'graph'],
      ['graph-node:ablate:gate:1', 'graph-node']
    ])
    const decision = graphCards([graph()], HERE)[1]
    expect(decision.kind === 'graph-node' && decision.data.next).toEqual(['big'])
  })

  it('brings the summary back under a new id once the graph ends', () => {
    expect(graphCards([graph({ state: 'done', nodes: [] })], HERE).map((card) => card.id)).toEqual([
      'graph:ablate:done:4'
    ])
  })

  it('leaves another chat’s graph alone unless that chat is gone and this one adopts it', () => {
    const elsewhere = graph({ owner: 'chat-2' })
    expect(graphCards([elsewhere], HERE)).toEqual([])
    expect(graphCards([elsewhere], { ...HERE, adoptsOrphans: true })).toHaveLength(2)
    expect(
      graphCards([elsewhere], { ...HERE, adoptsOrphans: true, openSessionIds: new Set(['chat-2']) })
    ).toEqual([])
  })
})
