// Research graph records: `<record root>/graphs/<id>.json` (`aster_graph/v1`), written atomically
// under a lock by the harness CLI and by the host that schedules the graph (orcad or the desktop).
// Each operation is a pure change on the record plus one locked read-modify-write here.
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { withFileLock, writeJsonAtomically } from './research-file-transactions.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { researchPaths } from './research-layout.mjs'
import {
  GRAPH_ID,
  GRAPH_SCHEMA,
  MAX_EXTEND_ROUNDS,
  MAX_NODES,
  MAX_REPAIR_CYCLES,
  graphHeader,
  lint,
  reasonText,
  refuse,
  requireGraph,
  requirePromptMarkers,
  validatedNode
} from './research-graph-schema.mjs'
import {
  SATISFIED_STATES,
  deriveStates,
  graphState,
  graphView,
  lastAttempt,
  repairRoot
} from './research-graph-state.mjs'

const SETTLE_OUTCOMES = new Set(['accepted', 'failed', 'blocked', 'retry', 'cancelled'])

/** Where a project's graphs live, from the layout helpers (never a hard-coded `.aster/`). */
export function graphPaths(projectPath, id = null) {
  const directory = path.join(researchPaths(projectPath).root, 'graphs')
  if (id === null) {
    return { directory }
  }
  const name = String(id)
  if (!GRAPH_ID.test(name)) {
    throw new HarnessError('invalid_argument', `Not a graph id: ${name}`)
  }
  return {
    directory,
    file: path.join(directory, `${name}.json`),
    lock: path.join(directory, `${name}.json.lock`),
    handoffs: path.join(directory, name)
  }
}

/** The handoff file a node's worker writes when it ends: status line first, then what it made. */
export function handoffPath(projectPath, id, nodeId) {
  return path.join(graphPaths(projectPath, id).handoffs, `${nodeId}.md`)
}

/** A short stable tag for Run ids, so `<node>-<tag>-<attempt>` stays within the Run id limit. */
export function graphTag(id) {
  return createHash('sha256').update(id).digest('hex').slice(0, 6)
}

function slugOf(name) {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
}

function parseRecord(text, file) {
  let record
  try {
    record = JSON.parse(text)
  } catch {
    throw new HarnessError('invalid_json', `Graph file is not JSON: ${file}`)
  }
  if (
    record?.schema !== GRAPH_SCHEMA ||
    !Array.isArray(record.nodes) ||
    !GRAPH_ID.test(record.id ?? '')
  ) {
    throw new HarnessError('invalid_graph', `Not an ${GRAPH_SCHEMA} record: ${file}`)
  }
  return record
}

export async function readGraph(projectPath, id) {
  const project = await realpath(projectPath)
  const { file } = graphPaths(project, id)
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new HarnessError('not_found', `No graph "${id}" in this project.`)
    }
    throw error
  }
  return parseRecord(text, file)
}

/** Every graph of the project, newest first; unreadable files are reported, not thrown. */
export async function listGraphs(projectPath) {
  const project = await realpath(projectPath)
  const { directory } = graphPaths(project)
  const names = await readdir(directory).catch(() => [])
  const graphs = []
  const problems = []
  for (const name of names.filter((item) => item.endsWith('.json'))) {
    try {
      graphs.push(parseRecord(await readFile(path.join(directory, name), 'utf8'), name))
    } catch (error) {
      problems.push(`${name}: ${error.message}`)
    }
  }
  graphs.sort((left, right) => (left.createdAt < right.createdAt ? 1 : -1))
  return { graphs, problems }
}

/** One locked read-modify-write; `change(record)` mutates and may return a result. */
export async function updateGraph(projectPath, id, change, { now = new Date() } = {}) {
  const project = await realpath(projectPath)
  const paths = graphPaths(project, id)
  return withFileLock(paths.lock, async () => {
    const record = await readGraph(project, id)
    const result = await change(record)
    record.revision = (record.revision ?? 0) + 1
    record.updatedAt = now.toISOString()
    await writeJsonAtomically(paths.file, record)
    return { record, result }
  })
}

function nodeOf(record, nodeId) {
  const node = record.nodes.find((item) => item.id === nodeId)
  if (!node) {
    throw new HarnessError('not_found', `Graph ${record.id} has no node "${nodeId}".`)
  }
  return node
}

/** Validates a definition and saves it as a new graph. `owner` is the chat that defined it. */
export async function defineGraph(
  projectPath,
  raw,
  { now = new Date(), owner = null, replace = false } = {}
) {
  const project = await realpath(projectPath)
  const header = graphHeader(raw, slugOf)
  const nodes = raw.nodes.map((node) => validatedNode(node, { graphExperiment: header.experiment }))
  requireGraph(nodes)
  requirePromptMarkers(nodes)
  const paths = graphPaths(project, header.id)
  await mkdir(paths.directory, { recursive: true })
  return withFileLock(paths.lock, async () => {
    const existing = await readGraph(project, header.id).catch((error) =>
      error.code === 'not_found' ? null : Promise.reject(error)
    )
    if (existing) {
      const state = graphState(existing, deriveStates(existing))
      if (!replace || !['done', 'cancelled', 'stopped'].includes(state)) {
        throw refuse(
          'graph_exists',
          `A graph "${header.id}" already exists (${state}). Pick another id${state === 'running' ? '' : ', or pass --force'}.`
        )
      }
    }
    const record = {
      schema: GRAPH_SCHEMA,
      ...header,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      revision: 1,
      owner,
      cancelledAt: null,
      lint: lint(nodes),
      repairs: {},
      extends: [],
      nodes
    }
    await writeJsonAtomically(paths.file, record)
    return record
  })
}

/** Opens an attempt on a ready node (the scheduler's dispatch, or a person's card for a human node). */
export function openAttempt(record, nodeId, fields, now) {
  const node = nodeOf(record, nodeId)
  const state = deriveStates(record).get(nodeId)
  if (state !== 'ready') {
    throw refuse('not_ready', `Node ${nodeId} is ${state}, not ready.`)
  }
  const attempt = { n: node.attempts.length + 1, startedAt: now.toISOString(), ...fields }
  node.attempts.push(attempt)
  return attempt
}

/** Annotates the open attempt (worker, Run, progress, stuck flag) without settling it. */
export function noteAttempt(record, nodeId, fields) {
  const last = lastAttempt(nodeOf(record, nodeId))
  if (!last || last.settledAt) {
    throw refuse('not_open', `Node ${nodeId} has no open attempt.`)
  }
  Object.assign(last, fields)
  return last
}

/** Closes the open attempt: accepted, failed, blocked, retry (a provider error) or cancelled. */
export function settleAttempt(
  record,
  nodeId,
  { outcome, reason = null, by = 'aster', ...extra },
  now
) {
  if (!SETTLE_OUTCOMES.has(outcome)) {
    throw refuse('invalid_argument', `outcome is one of ${[...SETTLE_OUTCOMES].join(', ')}.`)
  }
  const last = lastAttempt(nodeOf(record, nodeId))
  if (!last || last.settledAt) {
    throw refuse('not_open', `Node ${nodeId} has no open attempt to settle.`)
  }
  Object.assign(last, extra, {
    settledAt: now.toISOString(),
    outcome,
    reason: reasonText(reason),
    by
  })
  return last
}

/** The person's decision on a human node's card; only `by: 'user'` is recorded. */
export function decideNode(record, nodeId, { decision, note = null, by }, now) {
  if (by !== 'user') {
    throw refuse('person_only', 'Only the person decides a human node, from its card in Aster.')
  }
  const node = nodeOf(record, nodeId)
  if (!node.human || lastAttempt(node)?.lane !== 'person') {
    throw refuse('not_person', `Node ${nodeId} is not waiting on the person.`)
  }
  return settleAttempt(
    record,
    nodeId,
    {
      outcome: decision === 'approved' ? 'accepted' : 'failed',
      reason: decision === 'approved' ? note : note ? `declined: ${String(note)}` : 'declined',
      by: 'user',
      decision
    },
    now
  )
}

/** A fresh attempt for a failed, blocked or cancelled node; a person's retry spends no repair cycle. */
export function retryNode(record, nodeId, { by }, now) {
  const node = nodeOf(record, nodeId)
  const state = deriveStates(record).get(nodeId)
  if (!['failed', 'blocked', 'cancelled'].includes(state)) {
    throw refuse(
      'not_retryable',
      `Node ${nodeId} is ${state}; only a failed, blocked or cancelled node is retried.`
    )
  }
  if (record.cancelledAt) {
    throw refuse('graph_cancelled', `Graph ${record.id} is cancelled.`)
  }
  delete node.cancelledAt
  node.reoffer = { at: now.toISOString(), by }
  return node
}

/** Cancels one node: its open attempt closes as cancelled, and what waits on it waits. */
export function cancelNode(record, nodeId, { by }, now) {
  const node = nodeOf(record, nodeId)
  const state = deriveStates(record).get(nodeId)
  if (SATISFIED_STATES.includes(state) || state === 'cancelled') {
    throw refuse('not_cancellable', `Node ${nodeId} is ${state}.`)
  }
  if (lastAttempt(node) && !lastAttempt(node).settledAt) {
    settleAttempt(record, nodeId, { outcome: 'cancelled', reason: `cancelled by ${by}`, by }, now)
  }
  node.cancelledAt = now.toISOString()
  return node
}

export function cancelGraph(record, { reason = null, by }, now) {
  if (record.cancelledAt) {
    throw refuse('graph_cancelled', `Graph ${record.id} is already cancelled.`)
  }
  const open = []
  for (const node of record.nodes) {
    const last = lastAttempt(node)
    if (last && !last.settledAt) {
      settleAttempt(
        record,
        node.id,
        { outcome: 'cancelled', reason: reason ?? `cancelled by ${by}`, by },
        now
      )
      open.push(node.id)
    }
  }
  record.cancelledAt = now.toISOString()
  record.cancelReason = reasonText(reason)
  return { stopped: open }
}

function descendants(record, nodeId) {
  const found = new Set()
  const frontier = [nodeId]
  while (frontier.length) {
    const current = frontier.pop()
    for (const node of record.nodes) {
      if (node.dependsOn.includes(current) && !found.has(node.id)) {
        found.add(node.id)
        frontier.push(node.id)
      }
    }
  }
  return found
}

function addedNodes(record, rawNodes, origin) {
  if (!Array.isArray(rawNodes)) {
    throw refuse('invalid_graph', 'Pass the new nodes as a JSON list (or {"nodes": [...]}).')
  }
  const nodes = rawNodes.map((raw) =>
    validatedNode(raw, { origin, graphExperiment: record.experiment })
  )
  requirePromptMarkers(nodes)
  if (record.nodes.length + nodes.length > MAX_NODES) {
    throw refuse(
      'too_many_nodes',
      `A graph holds at most ${MAX_NODES} nodes; this change would make ${record.nodes.length + nodes.length}.`
    )
  }
  return nodes
}

/**
 * A repair group for a failed or blocked node, at most `MAX_REPAIR_CYCLES` per original node. No
 * nodes re-runs the node itself; with nodes, the original counts as done once the group passes
 * (a verify node runs again instead).
 */
export function repairNode(record, rootId, rawNodes, { by = 'agent' }, now) {
  const root = nodeOf(record, rootId)
  const original = repairRoot(root) ?? rootId
  const states = deriveStates(record)
  if (!['failed', 'blocked'].includes(states.get(rootId))) {
    throw refuse(
      'not_failed',
      `Node ${rootId} is ${states.get(rootId)}; only a failed or blocked node is repaired.`
    )
  }
  const used = record.repairs[original]?.length ?? 0
  if (used >= MAX_REPAIR_CYCLES) {
    throw refuse(
      'repairs_exhausted',
      `Node ${original} has had its ${MAX_REPAIR_CYCLES} repairs. Tell the person, or cancel the graph.`
    )
  }
  const nodes = addedNodes(record, rawNodes, `repair:${original}`)
  const after = descendants(record, rootId)
  if (
    nodes.some((node) => node.dependsOn.some((parent) => parent === rootId || after.has(parent)))
  ) {
    throw refuse(
      'invalid_graph',
      `Repair nodes cannot wait on ${rootId}, the node they repair, or on what waits on it.`
    )
  }
  const all = [...record.nodes, ...nodes]
  const added = nodes.map((node) => node.id)
  // Why: a repaired node does not run again (a verify node does, after its group), so its scope is
  // the group's to take; everything that waits on it runs after the group.
  const rerun = root.kind === 'verify'
  const live = all.filter(
    (node) =>
      !SATISFIED_STATES.includes(states.get(node.id) ?? 'new') && (rerun || node.id !== rootId)
  )
  const waiting = record.nodes
    .filter((node) => node.dependsOn.includes(rootId))
    .map((node) => node.id)
  requireGraph(all, {
    editable: live.map((node) => node.id),
    involving: added,
    before: Object.fromEntries([...waiting, ...(rerun ? [rootId] : [])].map((id) => [id, added]))
  })
  record.nodes.push(...nodes)
  record.repairs[original] = [...(record.repairs[original] ?? []), added]
  if (!nodes.length) {
    root.reoffer = { at: now.toISOString(), by, repair: used + 1 }
  }
  return { root: original, cycle: used + 1, added }
}

/** A round of nodes added to a graph whose every node passed, at most `MAX_EXTEND_ROUNDS` per graph. */
export function extendGraph(record, rawNodes) {
  const states = deriveStates(record)
  if (graphState(record, states) !== 'done') {
    throw refuse(
      'not_done',
      'Extend a graph once every node has passed; repair a failed node instead.'
    )
  }
  if ((record.extends?.length ?? 0) >= MAX_EXTEND_ROUNDS) {
    throw refuse(
      'extends_exhausted',
      `This graph has had its ${MAX_EXTEND_ROUNDS} extend rounds. Define a new graph.`
    )
  }
  const round = (record.extends?.length ?? 0) + 1
  const nodes = addedNodes(record, rawNodes, `extend:${round}`)
  if (!nodes.length) {
    throw refuse('invalid_graph', 'An extend round adds at least one node.')
  }
  const all = [...record.nodes, ...nodes]
  requireGraph(all, {
    editable: nodes.map((node) => node.id),
    involving: nodes.map((node) => node.id)
  })
  record.nodes.push(...nodes)
  record.extends = [...(record.extends ?? []), nodes.map((node) => node.id)]
  record.lint = [...new Set([...(record.lint ?? []), ...lint(all, { defining: false })])]
  return { round, added: nodes.map((node) => node.id) }
}

/** Saves one change made by the functions above and returns the fresh view. */
export async function changeGraph(projectPath, id, change, { now = new Date() } = {}) {
  const { record, result } = await updateGraph(projectPath, id, (current) => change(current, now), {
    now
  })
  return { result, graph: graphView(record, now) }
}

/** The graph's id when exactly one is active (not done or cancelled); for commands that omit it. */
export async function soleActiveGraph(projectPath) {
  const { graphs } = await listGraphs(projectPath)
  const active = graphs.filter(
    (record) => !['done', 'cancelled'].includes(graphState(record, deriveStates(record)))
  )
  if (active.length !== 1) {
    throw new HarnessError(
      'invalid_argument',
      active.length
        ? `Name the graph: ${active.map((record) => record.id).join(', ')} are active.`
        : 'No active graph in this project.'
    )
  }
  return active[0].id
}
