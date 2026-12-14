import { randomUUID } from 'node:crypto'
import type { GraphAttempt, GraphNode } from '../../../research-harness/research-graph-schema.mjs'
import {
  graphTag,
  handoffPath,
  openAttempt,
  settleAttempt
} from '../../../research-harness/research-graph-records.mjs'
import { nodeTask } from '../../../research-harness/research-graph-report.mjs'
import {
  deriveStates,
  graphTopology,
  lastAttempt
} from '../../../research-harness/research-graph-state.mjs'
import {
  attemptToken,
  combineCriteria,
  proseReviewPrompt
} from '../../../research-harness/research-graph-verify.mjs'
import type { ModelWorkCategory } from '../../../shared/model-work-categories'
import { createStructuredAgentSessionId } from '../../../shared/structured-agent-session-create'
import {
  agentProvider,
  errorText,
  isAgentNode,
  MAX_LAUNCH_TRIES,
  openAgentAttempts,
  otherProvider,
  serverKey,
  type GraphAdvanceContext,
  type GraphAgentLaunch
} from './research-graph-advance-types'

// The start step of a graph pass: ready nodes in critical-path order, each within the host's
// agent slots (3 by default, and the graph's own cap) and the free GPUs of its server.

/** Ready nodes, the critical path first, then by layer and record order. */
function readyOrder(advance: GraphAdvanceContext): GraphNode[] {
  const states = deriveStates(advance.record)
  const { layers, criticalPath } = graphTopology(advance.record, states)
  const layer = new Map(layers.flatMap((ids, index) => ids.map((id) => [id, index] as const)))
  const critical = new Set(criticalPath)
  return advance.record.nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => states.get(node.id) === 'ready')
    .sort(
      (left, right) =>
        Number(critical.has(right.node.id)) - Number(critical.has(left.node.id)) ||
        (layer.get(left.node.id) ?? 0) - (layer.get(right.node.id) ?? 0) ||
        left.index - right.index
    )
    .map(({ node }) => node)
}

export async function dispatchReadyNodes(advance: GraphAdvanceContext): Promise<void> {
  let graphAgents = openAgentAttempts(advance.record)
  for (const node of readyOrder(advance)) {
    if (node.human) {
      await advance.change((record) =>
        openAttempt(record, node.id, { lane: 'person' }, advance.now)
      )
    } else if (node.kind === 'run') {
      await dispatchRun(advance, node)
    } else if (node.kind === 'verify') {
      const used = await dispatchVerify(advance, node, graphAgents)
      graphAgents += used
    } else if (isAgentNode(node)) {
      if (advance.budget.agentFree <= 0 || graphAgents >= advance.record.agentSlots) {
        advance.waitingFor.push({ node: node.id, resource: 'agent' })
        continue
      }
      if (await dispatchAgent(advance, node)) {
        advance.budget.agentFree -= 1
        graphAgents += 1
      }
    }
  }
}

async function gpuRoom(advance: GraphAdvanceContext, server: string | null): Promise<number> {
  const key = serverKey(server)
  if (!advance.budget.gpuFree.has(key)) {
    advance.budget.gpuFree.set(key, await advance.budget.gpuStatus(server).catch(() => null))
  }
  const free = advance.budget.gpuFree.get(key) ?? null
  // Why: with no reading (no limits set, no queue), one GPU Run at a time per server.
  return free === null
    ? (advance.budget.gpuOpen.get(key) ?? 0) > 0
      ? 0
      : Number.POSITIVE_INFINITY
    : free
}

async function dispatchRun(advance: GraphAdvanceContext, node: GraphNode): Promise<void> {
  const key = serverKey(node.server)
  if (node.gpu > 0) {
    const room = await gpuRoom(advance, node.server ?? null)
    if (room < node.gpu) {
      advance.waitingFor.push({ node: node.id, resource: 'gpu' })
      return
    }
    const free = advance.budget.gpuFree.get(key)
    if (free !== null && free !== undefined) {
      advance.budget.gpuFree.set(key, free - node.gpu)
    }
    advance.budget.gpuOpen.set(key, (advance.budget.gpuOpen.get(key) ?? 0) + node.gpu)
  }
  const attemptNo = node.attempts.length + 1
  const runId = `${node.id}-${graphTag(advance.record.id)}-${attemptNo}`
  const ref = `${node.run?.experiment ?? advance.record.experiment}/${runId}`
  const opened = await advance.change((record) =>
    openAttempt(record, node.id, { lane: 'run', run: ref, runId }, advance.now)
  )
  if (!opened) {
    return
  }
  const launched = await advance.deps
    .launchRun({ project: advance.project, graphId: advance.record.id, node, runId })
    .catch((error: unknown) => ({ state: 'failed' as const, reason: errorText(error) }))
  await advance.afterRunLaunch(node.id, launched)
}

function inputsFor(advance: GraphAdvanceContext, node: GraphNode): string[] {
  return node.dependsOn.flatMap((parentId) => {
    const parent = advance.record.nodes.find((item) => item.id === parentId)
    const last = parent ? lastAttempt(parent) : null
    if (parent?.kind === 'run' && last?.run) {
      return [`Run ${last.run} (aster research status --run ${last.run})`]
    }
    return parent && !parent.human
      ? [handoffPath(advance.project, advance.record.id, parentId)]
      : []
  })
}

/** Starts an agent on the node, walking the O3 chain on a provider refusal. */
async function launchWorker(
  advance: GraphAdvanceContext,
  node: GraphNode,
  lane: 'agent' | 'verify',
  category: ModelWorkCategory,
  extra: Partial<GraphAttempt>,
  taskText: (provider: string) => string
): Promise<boolean> {
  const opened = await advance.change((record) =>
    openAttempt(record, node.id, { lane, routeAttempt: 0, ...extra }, advance.now)
  )
  if (!opened) {
    return false
  }
  const author = agentProvider(advance.record)
  const first = lane === 'verify' ? otherProvider(author) : author
  const tries: ['claude' | 'codex', number][] = [
    [first, 0],
    [first, 1],
    [otherProvider(first), 0]
  ]
  let reason = 'no provider could start'
  for (const [provider, routeAttempt] of tries.slice(0, MAX_LAUNCH_TRIES)) {
    // Why before the launch: the app hides the worker chat from the person's list as soon as its
    // tab appears, and the write-scope guard holds from the worker's first tool call.
    const sessionId = createStructuredAgentSessionId(provider, randomUUID)
    const scope = {
      project: advance.project,
      graphId: advance.record.id,
      nodeId: node.id,
      writeScope: lane === 'verify' ? [] : node.writeScope,
      handoff: handoffPath(advance.project, advance.record.id, node.id)
    }
    await advance.note(node.id, {
      worker: { sessionId, agent: provider, model: null },
      routeAttempt,
      provider
    })
    await advance.deps.setScope(sessionId, scope)
    const launched = await advance.deps
      .launchAgent({
        project: advance.project,
        graphId: advance.record.id,
        nodeId: node.id,
        sessionId,
        category,
        provider,
        routeAttempt,
        label: `${advance.record.name} · ${node.id}`,
        prompt: taskText
      })
      .catch((error: unknown): GraphAgentLaunch => ({
        ok: false,
        reason: errorText(error),
        providerError: false
      }))
    if (launched.ok) {
      await advance.note(node.id, {
        worker: { sessionId: launched.sessionId, agent: launched.agent, model: launched.model }
      })
      return true
    }
    await advance.deps.clearScope(sessionId).catch(() => undefined)
    reason = launched.reason
    if (!launched.providerError) {
      break
    }
  }
  await advance.settle(node.id, 'failed', `launch_failed: ${reason}`)
  return false
}

function dispatchAgent(advance: GraphAdvanceContext, node: GraphNode): Promise<boolean> {
  const handoff = handoffPath(advance.project, advance.record.id, node.id)
  const inputs = inputsFor(advance, node)
  return launchWorker(advance, node, 'agent', node.category ?? 'analysis', {}, (provider) =>
    nodeTask({ graph: advance.record, node, provider, handoff, inputs })
  )
}

/** Deterministic first; a review-cross worker reads prose only for criteria the records meet. */
async function dispatchVerify(
  advance: GraphAdvanceContext,
  node: GraphNode,
  graphAgents: number
): Promise<number> {
  const results = await advance.deps.checkCriteria(advance.project, node.criteria ?? [])
  const deterministic = results.map(({ id, status, reasons }) => ({ id, status, reasons }))
  const wantsProse = node.prose !== false && results.some((result) => result.status === 'met')
  if (!wantsProse) {
    await advance.change((record) => {
      openAttempt(record, node.id, { lane: 'verify', deterministic }, advance.now)
      return settleAttempt(
        record,
        node.id,
        { outcome: 'accepted', reason: null, criteria: combineCriteria(results, null) },
        advance.now
      )
    })
    return 0
  }
  if (advance.budget.agentFree <= 0 || graphAgents >= advance.record.agentSlots) {
    advance.waitingFor.push({ node: node.id, resource: 'agent' })
    return 0
  }
  const token = attemptToken()
  const handoff = handoffPath(advance.project, advance.record.id, node.id)
  const prompt = proseReviewPrompt(results, { token, handoff })
  const started = await launchWorker(
    advance,
    node,
    'verify',
    node.category ?? 'review-cross',
    { token, deterministic },
    (provider) =>
      nodeTask({ graph: advance.record, node, provider, handoff, inputs: [], extra: prompt })
  )
  if (started) {
    advance.budget.agentFree -= 1
  }
  return started ? 1 : 0
}
