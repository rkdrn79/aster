import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import { addClaim } from './research-claims.mjs'
import { createExperiment, createRun } from './research-project.mjs'
import {
  cancelGraph,
  changeGraph,
  decideNode,
  defineGraph,
  extendGraph,
  graphPaths,
  openAttempt,
  readGraph,
  repairNode,
  retryNode,
  settleAttempt
} from './research-graph-records.mjs'
import { lint, validatedNode } from './research-graph-schema.mjs'
import {
  deriveStates,
  goalVerdict,
  graphState,
  graphView,
  stuckNodes
} from './research-graph-state.mjs'
import { graphSummaryText, handoffStatus, nodeTask } from './research-graph-report.mjs'
import { evidenceFor } from './research-evidence.mjs'
import {
  checkCriteria,
  combineCriteria,
  criterionLines,
  parseCriterionLines
} from './research-graph-verify.mjs'

const NOW = new Date('2026-12-14T10:00:00.000Z')
const later = (minutes) => new Date(NOW.getTime() + minutes * 60_000)
const PROMPT = 'TASK: t. DELIVERABLE: d. SCOPE: s. VERIFY: v. STOP WHEN: done.'

function agent(id, extra = {}) {
  return { id, kind: 'analysis', prompt: PROMPT, ...extra }
}

function diamond() {
  return {
    name: 'Diamond',
    experiment: 'main',
    nodes: [
      { id: 'train', kind: 'run', run: { command: 'python train.py' }, gpu: 1 },
      agent('plot', { kind: 'figure', dependsOn: ['train'], writeScope: ['figures/'] }),
      agent('stats', { dependsOn: ['train'], writeScope: ['analysis/stats.md'] }),
      agent('write', {
        kind: 'write',
        dependsOn: ['plot', 'stats'],
        writeScope: ['paper/sections/*.tex']
      }),
      { id: 'check', kind: 'verify', dependsOn: ['write'], criteria: ['claim-1'] }
    ]
  }
}

async function withProject(task) {
  const project = await mkdtemp(path.join(os.tmpdir(), 'aster-graph-'))
  try {
    await createExperiment(project, 'Main')
    await task(project)
  } finally {
    await rm(project, { recursive: true, force: true })
  }
}

function settle(record, id, outcome, at, extra = {}) {
  openAttempt(record, id, {}, at)
  settleAttempt(record, id, { outcome, ...extra }, at)
}

describe('graph define', () => {
  test('saves under the record root with layers, critical path and lint', async () => {
    await withProject(async (project) => {
      const record = await defineGraph(project, diamond(), { now: NOW })
      assert.equal(record.id, 'diamond')
      assert.equal(
        graphPaths(project, 'diamond').file,
        path.join(project, '.aster', 'graphs', 'diamond.json')
      )
      const view = graphView(await readGraph(project, 'diamond'), NOW)
      assert.deepEqual(view.topology.layers, [['train'], ['plot', 'stats'], ['write'], ['check']])
      assert.deepEqual(view.topology.criticalPath, ['train', 'plot', 'write', 'check'])
      assert.equal(view.state, 'running')
      assert.deepEqual(view.lint, ['no_review_node', 'no_judgement_node'])
      assert.equal(view.nodes.find((node) => node.id === 'train').state, 'ready')
      assert.equal(view.nodes.find((node) => node.id === 'check').state, 'pending')
    })
  })

  test('refuses overlapping write scopes with no edge, naming each side', async () => {
    await withProject(async (project) => {
      const raw = {
        name: 'Overlap',
        nodes: [
          agent('a', { writeScope: ['paper/'] }),
          agent('b', { writeScope: ['./paper/intro.tex'] })
        ]
      }
      await assert.rejects(defineGraph(project, raw), {
        code: 'write_scope_overlap',
        message:
          'These nodes write overlapping paths with no edge between them: a writes paper/ and b writes ./paper/intro.tex. Make one of each pair depend on the other, or split the scope.'
      })
      raw.nodes[1].dependsOn = ['a']
      assert.equal((await defineGraph(project, raw)).nodes.length, 2)
    })
  })

  test('refuses more than 24 nodes, cycles, unknown parents and prompts with no marker', async () => {
    await withProject(async (project) => {
      const many = {
        name: 'Many',
        nodes: Array.from({ length: 25 }, (_, index) => agent(`n${index}`))
      }
      await assert.rejects(defineGraph(project, many), { code: 'too_many_nodes' })
      const cycle = {
        name: 'Cycle',
        nodes: [agent('a', { dependsOn: ['b'] }), agent('b', { dependsOn: ['a'] })]
      }
      await assert.rejects(defineGraph(project, cycle), {
        code: 'dependency_cycle',
        message: 'These nodes depend on each other in a circle: a, b.'
      })
      const ghost = { name: 'Ghost', nodes: [agent('a', { dependsOn: ['zz'] })] }
      await assert.rejects(defineGraph(project, ghost), {
        message: 'Node a depends on zz, which is not in the graph.'
      })
      const bare = { name: 'Bare', nodes: [agent('a', { prompt: 'just do it' })] }
      await assert.rejects(defineGraph(project, bare), { code: 'prompt_markers_missing' })
      const outside = { name: 'Out', nodes: [agent('a', { writeScope: ['../x'] })] }
      await assert.rejects(defineGraph(project, outside), /leaves the project/)
    })
  })

  test('lint names serial graphs, a missing judgement node and a missing review node', () => {
    const chain = ['a', 'b', 'c', 'd', 'e'].map((id, index, all) =>
      validatedNode(agent(id, { dependsOn: index ? [all[index - 1]] : [], writeScope: [`${id}/`] }))
    )
    const findings = lint(chain)
    assert.match(findings[0], /^serial_graph:5 build nodes, 5 of them in one chain/)
    assert.ok(findings.includes('no_verification_node'))
    assert.ok(findings.includes('no_review_node'))
    assert.ok(findings.includes('no_judgement_node'))
  })
})

describe('graph state', () => {
  test('a diamond advances layer by layer and ends verified once criteria are met', async () => {
    await withProject(async (project) => {
      const record = await defineGraph(project, diamond(), { now: NOW })
      settle(record, 'train', 'accepted', later(1))
      assert.deepEqual(
        ['plot', 'stats', 'write'].map((id) => deriveStates(record).get(id)),
        ['ready', 'ready', 'pending']
      )
      settle(record, 'plot', 'accepted', later(2))
      settle(record, 'stats', 'accepted', later(3))
      settle(record, 'write', 'accepted', later(4))
      settle(record, 'check', 'accepted', later(5), {
        criteria: { 'claim-1': { status: 'met', reasons: [] } }
      })
      const states = deriveStates(record)
      assert.equal(graphState(record, states), 'done')
      assert.deepEqual(goalVerdict(record, states), ['verified', []])
    })
  })

  test('a failure blocks what waits on it; a repair group stands in for it, two per node', async () => {
    await withProject(async (project) => {
      const record = await defineGraph(project, diamond(), { now: NOW })
      settle(record, 'train', 'accepted', later(1))
      settle(record, 'stats', 'failed', later(2), { reason: 'NaN in seed 2' })
      settle(record, 'plot', 'accepted', later(2))
      let states = deriveStates(record)
      assert.equal(states.get('write'), 'pending')
      assert.equal(graphState(record, states), 'needs_repair')
      repairNode(
        record,
        'stats',
        [agent('stats-fix', { dependsOn: ['train'], writeScope: ['analysis/stats.md'] })],
        { by: 'agent' },
        later(3)
      )
      assert.equal(deriveStates(record).get('stats-fix'), 'ready')
      settle(record, 'stats-fix', 'accepted', later(4))
      states = deriveStates(record)
      assert.equal(states.get('stats'), 'repaired')
      assert.equal(states.get('write'), 'ready')
      // The repair's scope may share the repaired node's paths: it runs before what waits on it.
      settle(record, 'write', 'failed', later(5))
      repairNode(record, 'write', [], { by: 'agent' }, later(6))
      assert.equal(deriveStates(record).get('write'), 'ready')
      settle(record, 'write', 'failed', later(7))
      repairNode(record, 'write', [], { by: 'agent' }, later(8))
      settle(record, 'write', 'failed', later(9))
      assert.throws(() => repairNode(record, 'write', [], { by: 'agent' }, later(10)), {
        code: 'repairs_exhausted'
      })
      assert.equal(graphState(record, deriveStates(record)), 'stopped')
      // A person's retry spends no repair cycle.
      retryNode(record, 'write', { by: 'user' }, later(11))
      assert.equal(deriveStates(record).get('write'), 'ready')
    })
  })

  test('a human node waits on the person and only the person decides it', async () => {
    await withProject(async (project) => {
      const raw = {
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
      }
      const record = await defineGraph(project, raw, { now: NOW })
      openAttempt(record, 'approve', { lane: 'person' }, later(1))
      assert.equal(deriveStates(record).get('approve'), 'waiting_person')
      assert.throws(
        () => decideNode(record, 'approve', { decision: 'approved', by: 'agent' }, later(2)),
        {
          code: 'person_only'
        }
      )
      decideNode(record, 'approve', { decision: 'approved', note: 'ok', by: 'user' }, later(2))
      assert.equal(deriveStates(record).get('big'), 'ready')
    })
  })

  test('an open worker with no progress for over an hour is stuck; a person card never is', async () => {
    await withProject(async (project) => {
      const record = await defineGraph(project, diamond(), { now: NOW })
      openAttempt(record, 'train', {}, NOW)
      const states = deriveStates(record)
      assert.deepEqual(stuckNodes(record, states, later(59)), [])
      assert.deepEqual(stuckNodes(record, states, later(61)), [['train', 3660]])
      record.nodes[0].attempts[0].progressAt = later(30).toISOString()
      assert.deepEqual(stuckNodes(record, states, later(61)), [])
    })
  })

  test('extend adds a round to a finished graph; cancel closes open attempts', async () => {
    await withProject(async (project) => {
      const record = await defineGraph(project, { name: 'One', nodes: [agent('a')] }, { now: NOW })
      assert.throws(() => extendGraph(record, [agent('b')]), { code: 'not_done' })
      settle(record, 'a', 'accepted', later(1))
      assert.deepEqual(extendGraph(record, [agent('b', { dependsOn: ['a'] })]), {
        round: 1,
        added: ['b']
      })
      openAttempt(record, 'b', {}, later(2))
      assert.deepEqual(cancelGraph(record, { by: 'user' }, later(3)), { stopped: ['b'] })
      assert.equal(graphState(record, deriveStates(record)), 'cancelled')
    })
  })

  test('changeGraph saves under the lock and bumps the revision', async () => {
    await withProject(async (project) => {
      await defineGraph(project, diamond(), { now: NOW })
      const { graph } = await changeGraph(
        project,
        'diamond',
        (record, now) => openAttempt(record, 'train', {}, now),
        {
          now: later(1)
        }
      )
      assert.equal(graph.revision, 2)
      assert.equal(graph.nodes[0].state, 'running')
      const second = await changeGraph(project, 'diamond', (record, now) => {
        settleAttempt(record, 'train', { outcome: 'accepted' }, now)
        openAttempt(
          record,
          'plot',
          { lane: 'agent', worker: { sessionId: 'w1', agent: 'claude', model: null } },
          now
        )
        settleAttempt(record, 'plot', { outcome: 'failed' }, now)
        retryNode(record, 'plot', { by: 'user' }, now)
        return openAttempt(
          record,
          'plot',
          { lane: 'agent', worker: { sessionId: 'w2', agent: 'claude', model: null } },
          now
        )
      })
      assert.deepEqual(second.graph.nodes.find((node) => node.id === 'plot').workerSessionIds, [
        'w1',
        'w2'
      ])
      const saved = JSON.parse(await readFile(graphPaths(project, 'diamond').file, 'utf8'))
      assert.equal(saved.nodes[0].attempts.length, 1)
    })
  })
})

describe('worker text', () => {
  test('a node task names the skill, scope, inputs and handoff, and the summary lists layers', async () => {
    await withProject(async (project) => {
      const record = await defineGraph(project, diamond(), { now: NOW })
      const node = record.nodes.find((item) => item.id === 'stats')
      const task = nodeTask({
        graph: record,
        node,
        provider: 'claude',
        handoff: '/p/stats.md',
        inputs: ['/p/train.md']
      })
      assert.match(task, /^\/aster-analysis\n/)
      assert.match(task, /You may write only: analysis\/stats\.md, and your handoff file\./)
      assert.match(task, /STATUS: done/)
      assert.match(
        graphSummaryText(graphView(record, NOW)),
        /Critical path: train → plot → write → check/
      )
      assert.deepEqual(handoffStatus('STATUS: failed — OOM at step 3\nmore'), {
        status: 'failed',
        reason: 'OOM at step 3'
      })
      assert.equal(handoffStatus('no status'), null)
    })
  })
})

async function measuredRun(project, id, value) {
  const run = await createRun(project, {
    experiment: 'main',
    name: id,
    id,
    metricDefinitions: ['acc:maximize']
  })
  await writeFile(
    run.paths.metrics,
    `${JSON.stringify({ schemaVersion: 1, runId: id, step: 1, split: 'val', metrics: { acc: value } })}\n`
  )
  const manifest = JSON.parse(await readFile(run.paths.manifest, 'utf8'))
  manifest.execution = {
    state: 'succeeded',
    exitCode: 0,
    evidence: 'process-exit',
    source: 'aster-harness',
    observedAt: NOW.toISOString()
  }
  await writeFile(run.paths.manifest, JSON.stringify(manifest))
  return run
}

describe('verify node', () => {
  test('met: the Run is measured and the manuscript states its value', async () => {
    await withProject(async (project) => {
      await measuredRun(project, 'seed-1', 0.881)
      await writeFile(path.join(project, 'paper', 'main.tex'), 'Ours reaches 88.1\\% accuracy.\n')
      await addClaim(project, {
        text: 'Ours reaches 88.1% accuracy',
        evidence: { run: 'main/seed-1', metric: 'acc', split: 'val', select: 'last' },
        manuscript: { line: 1 }
      })
      // Why verified: a claim that cites the Run passes its audit, which O1's stages count as proof.
      assert.equal((await evidenceFor(project, 'main/seed-1')).stage, 'verified')
      const results = await checkCriteria(project, ['claim-1', 'claim-9'])
      assert.deepEqual(
        results.map(({ id, status, reasons }) => ({ id, status, reasons })),
        [
          { id: 'claim-1', status: 'met', reasons: [] },
          { id: 'claim-9', status: 'unobserved', reasons: ['claim_missing'] }
        ]
      )
      assert.deepEqual(criterionLines(results), [
        'CRITERION claim-1: met',
        'CRITERION claim-9: unobserved — claim_missing'
      ])
    })
  })

  test('unmet: the manuscript states another value, or the Run never measured', async () => {
    await withProject(async (project) => {
      await measuredRun(project, 'seed-1', 0.881)
      await writeFile(path.join(project, 'paper', 'main.tex'), 'Ours reaches 88.1\\% accuracy.\n')
      await addClaim(project, {
        text: 'Ours reaches 88.1% accuracy',
        evidence: { run: 'main/seed-1', metric: 'acc', split: 'val', select: 'last' },
        manuscript: { line: 1 }
      })
      await writeFile(path.join(project, 'paper', 'main.tex'), 'Ours reaches 91.0\\% accuracy.\n')
      const [changed] = await checkCriteria(project, ['claim-1'])
      assert.equal(changed.status, 'unmet')
      assert.deepEqual(changed.reasons, ['manuscript_value_differs'])
      const reported = async (_project, ref) => ({
        ref,
        phase: 'Run',
        stage: 'reported',
        label: 'Run · reported',
        basis: [],
        reason: null
      })
      await writeFile(path.join(project, 'paper', 'main.tex'), 'Ours reaches 88.1\\% accuracy.\n')
      const [low] = await checkCriteria(project, ['claim-1'], { evidenceFor: reported })
      assert.deepEqual(low.reasons, ['run_below_measured:main/seed-1:reported'])
    })
  })

  test('stale: O1 marks the Run stale after its code changed', async () => {
    await withProject(async (project) => {
      await measuredRun(project, 'seed-1', 0.881)
      await writeFile(path.join(project, 'paper', 'main.tex'), 'Ours reaches 88.1\\% accuracy.\n')
      await addClaim(project, {
        text: 'Ours reaches 88.1% accuracy',
        evidence: { run: 'main/seed-1', metric: 'acc', split: 'val', select: 'last' },
        manuscript: { line: 1 }
      })
      const stale = async (_project, ref) => ({
        ref,
        phase: 'Run',
        stage: 'stale',
        label: 'Run · stale',
        basis: [],
        reason: 'code changed'
      })
      const [result] = await checkCriteria(project, ['claim-1'], { evidenceFor: stale })
      assert.equal(result.status, 'unmet')
      assert.deepEqual(result.reasons, ['run_stale:main/seed-1'])
    })
  })

  test('prose review lines count only with the attempt token, and only for met criteria', () => {
    const results = [
      { id: 'c1', status: 'met', reasons: [] },
      { id: 'c2', status: 'met', reasons: [] },
      { id: 'c3', status: 'unmet', reasons: ['manuscript_value_differs'] }
    ]
    const prose = parseCriterionLines(
      'STATUS: done\n- CRITERION c1 #abc123: met — fine\nCRITERION c2 #abc123: unmet — says significant\nCRITERION c3 #zzz: met',
      ['c1', 'c2', 'c3'],
      'abc123'
    )
    assert.deepEqual(combineCriteria(results, prose), {
      c1: { status: 'met', reasons: [] },
      c2: { status: 'unmet', reasons: ['prose_unmet: says significant'] },
      c3: { status: 'unmet', reasons: ['manuscript_value_differs'] }
    })
  })
})
