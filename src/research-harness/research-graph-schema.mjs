// Research graph definitions (`aster_graph/v1`): the node fields, the hard refusals at define and
// the advisory lint. The limits, the prompt markers and the lint names are taken from oh-my-hermes
// `src/plugin_bundle/omh/dag_run.py` (commit 71ce2a0, MIT, copyright (c) 2026 oh-my-hermes
// contributors); its parent-model-driven loop is not: Aster's server schedules the graph. Pure: no
// files, no clock.
import * as dagCore from './research-graph-dag-core.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { MODEL_WORK_CATEGORIES } from './research-model-chains.mjs'

export const GRAPH_SCHEMA = 'aster_graph/v1'
export const GRAPH_NODE_KINDS = Object.freeze([
  'run',
  'analysis',
  'write',
  'figure',
  'audit',
  'verify'
])
/** Kinds an Aster-launched agent works on; a verify node's agent only reads prose against claims. */
export const AGENT_NODE_KINDS = Object.freeze(['analysis', 'write', 'figure', 'audit'])
// Aster's contract caps a graph at 24 nodes (OMH allows 48).
export const MAX_NODES = 24
export const MAX_PROMPT_CHARS = 3_000
export const MAX_LABEL_CHARS = 80
export const MAX_NAME_CHARS = 48
export const MAX_GOAL_CHARS = 240
export const MAX_SCOPE_ENTRIES = 16
export const MAX_SCOPE_CHARS = 200
export const OVERLAPS_NAMED = 20
export const MAX_REASON_CHARS = 200
export const MAX_CRITERIA = 12
export const MAX_REPAIR_CYCLES = 2
export const MAX_EXTEND_ROUNDS = 2
export const MAX_PROVIDER_RETRIES = 1
export const STUCK_AFTER_SECONDS = 3_600
export const PROMPT_MARKERS = Object.freeze(['TASK', 'DELIVERABLE', 'SCOPE', 'VERIFY', 'STOP WHEN'])
export const SERIAL_GRAPH_NODES = 5
export const SERIAL_GRAPH_SHARE = 0.8
export const JUDGEMENT_GRAPH_NODES = 4
export const VERDICTS = Object.freeze(['verified', 'unverified', 'verify_failed'])
export const CRITERION_STATUSES = Object.freeze(['met', 'unmet', 'unobserved'])
export const DEFAULT_AGENT_SLOTS = 3
export const MAX_AGENT_SLOTS = 8
export const MAX_GPUS_PER_NODE = 64
/** The work category a node gets when it names none (O3 chains pick its model). */
export const DEFAULT_NODE_CATEGORY = Object.freeze({
  run: null,
  analysis: 'analysis',
  write: 'writing',
  figure: 'figures',
  audit: 'review-claims',
  verify: 'review-cross'
})
// Categories that judge rather than build, for `no_judgement_node` (OMH: ultrabrain, architect).
const JUDGEMENT_CATEGORIES = new Set(['experiment-design', 'synthesize'])
const BUILD_KINDS = new Set(['run', 'analysis', 'write', 'figure'])
const NODE_FIELDS = new Set([
  'id',
  'label',
  'kind',
  'category',
  'prompt',
  'dependsOn',
  'writeScope',
  'gpu',
  'human',
  'server',
  'run',
  'criteria',
  'prose'
])
const RUN_FIELDS = new Set(['experiment', 'command', 'name', 'time', 'cwd'])
const GRAPH_FIELDS = new Set(['schema', 'id', 'name', 'goal', 'experiment', 'agentSlots', 'nodes'])
const NODE_ID = /^[a-z0-9][a-z0-9-]{0,31}$/
export const GRAPH_ID = /^[a-z0-9][a-z0-9-]{0,47}$/
const CLAIM_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/
const SERVER_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const EXPERIMENT = /^[\p{L}\p{N}][\p{L}\p{N}-]{0,63}$/u
const TIME_LIMIT = /^\d{1,4}(?:[smhd]|:\d{2}(?::\d{2})?)?$/
const MARKER_PATTERNS = Object.fromEntries(
  PROMPT_MARKERS.map((marker) => [
    marker,
    new RegExp(`(?<![A-Za-z])${marker.split(' ').join('\\s+')}\\s*:`, 'i')
  ])
)

export function refuse(code, message) {
  return new HarnessError(code, message)
}

// Control characters other than tab and newline (a pattern would need control escapes).
function hasControl(value) {
  for (const char of value) {
    const code = char.charCodeAt(0)
    if ((code < 32 && code !== 9 && code !== 10) || code === 127) {
      return true
    }
  }
  return false
}

function plain(value, limit, what) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || hasControl(value)) {
    throw refuse('invalid_graph', `${what} must be plain text of at most ${limit} characters.`)
  }
  return value.trim()
}

function idOf(value, pattern, what) {
  if (typeof value !== 'string' || !pattern.test(value)) {
    throw refuse('invalid_graph', `${what} must match ${pattern.source}.`)
  }
  return value
}

function scopeEntry(value, nodeId) {
  const entry = plain(value, MAX_SCOPE_CHARS, `Node ${nodeId}: a writeScope entry`)
  const [under] = dagCore.scopePath(entry)
  if (entry.startsWith('/') || /^[A-Za-z]:/.test(entry) || under[0] === '..') {
    throw refuse(
      'invalid_graph',
      `Node ${nodeId}: writeScope entry "${entry}" leaves the project; scopes are project-relative paths or globs.`
    )
  }
  return entry
}

function gpuCount(value, nodeId) {
  if (value === undefined || value === false || value === null) {
    return 0
  }
  if (value === true) {
    return 1
  }
  if (!Number.isInteger(value) || value < 0 || value > MAX_GPUS_PER_NODE) {
    throw refuse(
      'invalid_graph',
      `Node ${nodeId}: gpu is true, false or a count up to ${MAX_GPUS_PER_NODE}.`
    )
  }
  return value
}

function runSpec(raw, nodeId, graphExperiment) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw refuse(
      'invalid_graph',
      `Node ${nodeId}: a run node needs run: {command, experiment?, time?}.`
    )
  }
  const unknown = Object.keys(raw).filter((key) => !RUN_FIELDS.has(key))
  if (unknown.length) {
    throw refuse('invalid_graph', `Node ${nodeId}: run has unknown fields ${unknown.join(', ')}.`)
  }
  const experiment = raw.experiment ?? graphExperiment
  if (!experiment) {
    throw refuse(
      'invalid_graph',
      `Node ${nodeId}: name the Run's Experiment (run.experiment, or the graph's experiment).`
    )
  }
  return {
    experiment: idOf(experiment, EXPERIMENT, `Node ${nodeId}: run.experiment`),
    command: plain(raw.command, 2_000, `Node ${nodeId}: run.command`),
    ...(raw.name === undefined
      ? {}
      : { name: plain(raw.name, MAX_LABEL_CHARS, `Node ${nodeId}: run.name`) }),
    ...(raw.time === undefined
      ? {}
      : { time: idOf(raw.time, TIME_LIMIT, `Node ${nodeId}: run.time`) }),
    ...(raw.cwd === undefined ? {} : { cwd: scopeEntry(raw.cwd, nodeId) })
  }
}

/** One node as stored, or a refusal naming the node. `origin` is where it came from. */
export function validatedNode(raw, { origin = 'define', graphExperiment = null } = {}) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw refuse(
      'invalid_graph',
      'Each node is an object with id, kind and the fields its kind needs.'
    )
  }
  const id = idOf(raw.id, NODE_ID, 'A node id')
  const unknown = Object.keys(raw).filter((key) => !NODE_FIELDS.has(key))
  if (unknown.length) {
    throw refuse('invalid_graph', `Node ${id}: unknown fields ${unknown.join(', ')}.`)
  }
  if (!GRAPH_NODE_KINDS.includes(raw.kind)) {
    throw refuse('invalid_graph', `Node ${id}: kind is one of ${GRAPH_NODE_KINDS.join(', ')}.`)
  }
  const kind = raw.kind
  const category = raw.category ?? DEFAULT_NODE_CATEGORY[kind]
  if (category !== null && !MODEL_WORK_CATEGORIES.includes(category)) {
    throw refuse(
      'invalid_graph',
      `Node ${id}: category is one of ${MODEL_WORK_CATEGORIES.join(', ')}.`
    )
  }
  const human = raw.human === true
  const prompt =
    raw.prompt === undefined ? '' : plain(raw.prompt, MAX_PROMPT_CHARS, `Node ${id}: prompt`)
  if (!prompt && (AGENT_NODE_KINDS.includes(kind) || human)) {
    throw refuse(
      'invalid_graph',
      `Node ${id}: ${human ? 'a person' : 'an agent'} node needs a prompt.`
    )
  }
  const dependsOn = raw.dependsOn ?? []
  if (!Array.isArray(dependsOn) || dependsOn.some((parent) => typeof parent !== 'string')) {
    throw refuse('invalid_graph', `Node ${id}: dependsOn is a list of node ids.`)
  }
  const scope = raw.writeScope ?? []
  if (!Array.isArray(scope) || scope.length > MAX_SCOPE_ENTRIES) {
    throw refuse(
      'invalid_graph',
      `Node ${id}: writeScope is a list of at most ${MAX_SCOPE_ENTRIES} paths or globs.`
    )
  }
  const gpu = gpuCount(raw.gpu, id)
  if ((gpu || raw.server !== undefined) && kind !== 'run') {
    throw refuse('invalid_graph', `Node ${id}: only a run node takes gpu or server.`)
  }
  const node = {
    id,
    ...(raw.label === undefined
      ? {}
      : { label: plain(raw.label, MAX_LABEL_CHARS, `Node ${id}: label`) }),
    kind,
    category,
    prompt,
    dependsOn: [...new Set(dependsOn)],
    writeScope: [...new Set(scope.map((entry) => scopeEntry(entry, id)))],
    gpu,
    human,
    ...(raw.server === undefined
      ? {}
      : { server: idOf(raw.server, SERVER_NAME, `Node ${id}: server`) }),
    origin,
    attempts: []
  }
  if (kind === 'run' && !human) {
    node.run = runSpec(raw.run, id, graphExperiment)
    if (node.server && !node.run.time) {
      throw refuse(
        'invalid_graph',
        `Node ${id}: a Run sent to another server needs run.time (for example "2h").`
      )
    }
  } else if (raw.run !== undefined) {
    throw refuse('invalid_graph', `Node ${id}: only a run node takes run.`)
  }
  if (kind === 'verify') {
    const criteria = raw.criteria ?? []
    if (!Array.isArray(criteria) || !criteria.length || criteria.length > MAX_CRITERIA) {
      throw refuse(
        'invalid_graph',
        `Node ${id}: a verify node lists 1 to ${MAX_CRITERIA} claim ids as criteria.`
      )
    }
    node.criteria = [
      ...new Set(criteria.map((claim) => idOf(claim, CLAIM_ID, `Node ${id}: a criterion`)))
    ]
    node.prose = raw.prose !== false
  } else if (raw.criteria !== undefined || raw.prose !== undefined) {
    throw refuse('invalid_graph', `Node ${id}: only a verify node takes criteria and prose.`)
  }
  return node
}

export function markerlessNodes(nodes) {
  return nodes
    .filter((node) => AGENT_NODE_KINDS.includes(node.kind) && !node.human)
    .filter((node) => !Object.values(MARKER_PATTERNS).some((pattern) => pattern.test(node.prompt)))
    .map((node) => node.id)
}

/**
 * The hard refusals over a whole graph: references, cycles, and write scopes shared without an edge.
 * Scopes are compared as paths (`sharedScopePairs` asPaths). `editable` limits the scope check to
 * pairs of nodes that can still run; `involving` to pairs with a new node in them; `before` adds
 * orderings the check counts as edges ({node: nodes ordered before it}).
 */
export function requireGraph(nodes, { editable = null, involving = [], before = {} } = {}) {
  const ids = nodes.map((node) => node.id)
  if (new Set(ids).size !== ids.length) {
    throw refuse('duplicate_node_id', 'Each node id must be unique in the graph.')
  }
  const known = new Set(ids)
  const parents = new Map(nodes.map((node) => [node.id, node.dependsOn]))
  for (const node of nodes) {
    const problem = dagCore.edgeProblem(node.id, node.dependsOn, known)
    if (problem?.[0] === dagCore.UNKNOWN_DEPENDENCY) {
      throw refuse(
        'unknown_dependency',
        `Node ${node.id} depends on ${problem[1]}, which is not in the graph.`
      )
    }
    if (problem) {
      throw refuse('self_dependency', `Node ${node.id} cannot depend on itself.`)
    }
  }
  const [, stuck] = dagCore.layerOf(ids, parents)
  if (stuck.length) {
    throw refuse(
      'dependency_cycle',
      `These nodes depend on each other in a circle: ${stuck.join(', ')}.`
    )
  }
  const checked = editable ? new Set(editable) : known
  const fresh = new Set(involving)
  const scopes = new Map(nodes.map((node) => [node.id, node.writeScope]))
  const ordered = new Map(ids.map((id) => [id, [...parents.get(id), ...(before[id] ?? [])]]))
  const overlaps = dagCore
    .sharedScopePairs([...scopes.entries()], ordered, { asPaths: true })
    .filter(
      ([first, second, , joined]) =>
        !joined &&
        checked.has(first) &&
        checked.has(second) &&
        (!fresh.size || fresh.has(first) || fresh.has(second))
    )
    .map(([first, second, shared]) => {
      const of = (node) => shared.filter((entry) => scopes.get(node).includes(entry)).join(', ')
      return `${first} writes ${of(first)} and ${second} writes ${of(second)}`
    })
  if (overlaps.length) {
    const more = overlaps.length - OVERLAPS_NAMED
    throw refuse(
      'write_scope_overlap',
      `These nodes write overlapping paths with no edge between them: ${overlaps.slice(0, OVERLAPS_NAMED).join('; ')}` +
        `${more > 0 ? ` and ${more} more pairs` : ''}. Make one of each pair depend on the other, or split the scope.`
    )
  }
}

export function requirePromptMarkers(nodes) {
  const missing = markerlessNodes(nodes)
  if (missing.length) {
    throw refuse(
      'prompt_markers_missing',
      `Node${missing.length > 1 ? 's' : ''} ${missing.join(', ')}: no prompt names any of ` +
        `${PROMPT_MARKERS.join(', ')}; add them (a partial set stays a lint finding).`
    )
  }
}

/** (how many build nodes, the most of them on one dependency path); audit and verify nodes do not count. */
export function buildChain(nodes) {
  const ids = nodes.map((node) => node.id)
  const parents = new Map(nodes.map((node) => [node.id, node.dependsOn]))
  const builds = new Set(
    nodes.filter((node) => BUILD_KINDS.has(node.kind) && !node.human).map((node) => node.id)
  )
  const [placed] = dagCore.layerOf(ids, parents)
  const depth = new Map()
  const order = [...placed.keys()].sort(
    (left, right) => placed.get(left) - placed.get(right) || (left < right ? -1 : 1)
  )
  for (const id of order) {
    const above = parents
      .get(id)
      .filter((parent) => depth.has(parent))
      .map((parent) => depth.get(parent))
    depth.set(id, (builds.has(id) ? 1 : 0) + Math.max(0, ...above))
  }
  return [builds.size, Math.max(0, ...depth.values())]
}

/** Advisory findings: they never refuse a graph, and the graph records them. */
export function lint(nodes, { defining = true } = {}) {
  const findings = []
  for (const node of nodes) {
    if (!AGENT_NODE_KINDS.includes(node.kind) || node.human) {
      continue
    }
    const missing = PROMPT_MARKERS.filter((marker) => !MARKER_PATTERNS[marker].test(node.prompt))
    if (missing.length) {
      findings.push(
        `missing_markers:${node.id}:${missing.map((marker) => marker.replace(' ', '_')).join(',')}`
      )
    }
  }
  if (nodes.length >= SERIAL_GRAPH_NODES) {
    const [builds, chain] = buildChain(nodes)
    if (builds > 1 && chain >= SERIAL_GRAPH_SHARE * builds) {
      findings.push(
        `serial_graph:${builds} build nodes, ${chain} of them in one chain; split it into parallel lanes ` +
          'where the work allows, or fold a small step that only follows another into the node it follows.'
      )
    }
  }
  if (nodes.length > 1 && !nodes.some((node) => node.kind === 'verify')) {
    findings.push('no_verification_node')
  }
  const writers = nodes.some(
    (node) => BUILD_KINDS.has(node.kind) && node.kind !== 'run' && node.writeScope.length
  )
  // A verify node checks claims against Runs; it is not a review of what the writers made.
  const reviewed = nodes.some(
    (node) =>
      node.kind === 'audit' ||
      (node.kind !== 'verify' &&
        (node.category === 'review-claims' || node.category === 'review-cross'))
  )
  if (nodes.length > 1 && writers && !reviewed) {
    findings.push('no_review_node')
  }
  const judged = nodes.some((node) => node.human || JUDGEMENT_CATEGORIES.has(node.category))
  if (defining && nodes.length >= JUDGEMENT_GRAPH_NODES && !judged) {
    findings.push('no_judgement_node')
  }
  return findings
}

/** The graph-level fields of a definition, validated; nodes are validated by the caller. */
export function graphHeader(raw, slugOf) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw refuse('invalid_graph', 'A graph definition is a JSON object with name and nodes.')
  }
  const unknown = Object.keys(raw).filter((key) => !GRAPH_FIELDS.has(key))
  if (unknown.length) {
    throw refuse('invalid_graph', `Unknown graph fields: ${unknown.join(', ')}.`)
  }
  if (raw.schema !== undefined && raw.schema !== GRAPH_SCHEMA) {
    throw refuse('invalid_graph', `schema must be ${GRAPH_SCHEMA}.`)
  }
  const name = plain(raw.name, MAX_NAME_CHARS, 'The graph name')
  const id = idOf(raw.id ?? slugOf(name), GRAPH_ID, 'The graph id')
  if (!Array.isArray(raw.nodes) || !raw.nodes.length) {
    throw refuse('invalid_graph', 'A graph needs at least one node.')
  }
  if (raw.nodes.length > MAX_NODES) {
    throw refuse(
      'too_many_nodes',
      `A graph holds at most ${MAX_NODES} nodes; this one has ${raw.nodes.length}. Split it.`
    )
  }
  const slots = raw.agentSlots ?? DEFAULT_AGENT_SLOTS
  if (!Number.isInteger(slots) || slots < 1 || slots > MAX_AGENT_SLOTS) {
    throw refuse('invalid_graph', `agentSlots is a whole number from 1 to ${MAX_AGENT_SLOTS}.`)
  }
  return {
    id,
    name,
    goal: raw.goal === undefined ? '' : plain(raw.goal, MAX_GOAL_CHARS, 'The goal'),
    experiment:
      raw.experiment === undefined
        ? null
        : idOf(raw.experiment, EXPERIMENT, 'The graph experiment'),
    agentSlots: slots
  }
}

/** A short reason as stored on an attempt: one line, cut to the limit. */
export function reasonText(value) {
  if (typeof value !== 'string') {
    return null
  }
  const line = value.replace(/\s+/g, ' ').trim()
  return line ? line.slice(0, MAX_REASON_CHARS) : null
}
