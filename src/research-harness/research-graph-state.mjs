// Research graph state, derived on every read and never stored (the OMH `dag_run.py` rule, MIT):
// node states from attempts, repairs and the person's decisions; the graph's state, its goal
// verdict, stuck nodes and the view every surface shows. Pure: no files, no clock (`now` is passed).
import * as dagCore from './research-graph-dag-core.mjs'
import {
  CRITERION_STATUSES,
  MAX_EXTEND_ROUNDS,
  MAX_REPAIR_CYCLES,
  STUCK_AFTER_SECONDS
} from './research-graph-schema.mjs'

/** States that let what waits on a node go ahead. */
export const SATISFIED_STATES = Object.freeze(['accepted', 'repaired'])
/** A node that has an attempt out: an agent or Run working, or a card waiting on the person. */
export const OPEN_STATES = Object.freeze(['running', 'waiting_person'])
const FAILED_STATES = new Set(['failed', 'blocked'])

const ms = (iso) => (iso ? Date.parse(iso) : Number.NaN)

export function lastAttempt(node) {
  return node.attempts?.length ? node.attempts.at(-1) : null
}

/** The node a repair node stands in for, from its `repair:<root>` origin; null for others. */
export function repairRoot(node) {
  return node.origin?.startsWith('repair:') ? node.origin.slice('repair:'.length) : null
}

export function cyclesLeft(record, nodeId) {
  const node = record.nodes.find((item) => item.id === nodeId)
  const root = (node && repairRoot(node)) || nodeId
  return MAX_REPAIR_CYCLES - (record.repairs?.[root]?.length ?? 0)
}

function attemptState(node) {
  const last = lastAttempt(node)
  if (!last) {
    return 'unstarted'
  }
  if (!last.settledAt) {
    return last.lane === 'person' ? 'waiting_person' : 'running'
  }
  if (last.outcome === 'accepted') {
    return 'accepted'
  }
  if (last.outcome === 'retry') {
    return 'unstarted'
  }
  const reoffered = node.reoffer && ms(node.reoffer.at) >= ms(last.settledAt)
  if (reoffered) {
    return 'unstarted'
  }
  return last.outcome === 'cancelled'
    ? 'cancelled'
    : last.outcome === 'blocked'
      ? 'blocked'
      : 'failed'
}

/**
 * Each node's state: `pending` (waits on a parent), `ready`, `running`, `waiting_person`,
 * `accepted`, `repaired` (a failed node whose latest repair group was all accepted), `failed`,
 * `blocked`, `cancelled` or `superseded` (an earlier repair group's node that never passed).
 */
export function deriveStates(record) {
  const byId = new Map(record.nodes.map((node) => [node.id, node]))
  // Why the groups too: a repaired node's state reads its repair group's, so the group comes first.
  const parents = new Map(
    record.nodes.map((node) => [
      node.id,
      [...node.dependsOn, ...(record.repairs?.[node.id] ?? []).flat()]
    ])
  )
  const [placed, unplaced] = dagCore.layerOf(
    record.nodes.map((node) => node.id),
    parents
  )
  const order = [
    ...[...placed.keys()].sort((left, right) => placed.get(left) - placed.get(right)),
    ...unplaced
  ]
  const superseded = new Set()
  for (const groups of Object.values(record.repairs ?? {})) {
    for (const group of groups.slice(0, -1)) {
      for (const id of group) {
        if (attemptState(byId.get(id) ?? { attempts: [] }) !== 'accepted') {
          superseded.add(id)
        }
      }
    }
  }
  const states = new Map()
  for (const id of order) {
    const node = byId.get(id)
    let state = superseded.has(id) ? 'superseded' : attemptState(node)
    if (FAILED_STATES.has(state)) {
      const group = record.repairs?.[id]?.at(-1) ?? []
      const passed = group.length > 0 && group.every((member) => states.get(member) === 'accepted')
      if (passed && node.kind !== 'verify') {
        state = 'repaired'
      } else if (passed) {
        const groupDone = Math.max(
          ...group.map((member) => ms(lastAttempt(byId.get(member))?.settledAt))
        )
        state = ms(lastAttempt(node).startedAt) < groupDone ? 'unstarted' : state
      }
    }
    if (state === 'unstarted') {
      const waiting = node.dependsOn.filter(
        (parent) => !SATISFIED_STATES.includes(states.get(parent))
      )
      state = waiting.length ? 'pending' : 'ready'
    }
    if (node.cancelledAt && !SATISFIED_STATES.includes(state) && state !== 'superseded') {
      state = 'cancelled'
    }
    if (record.cancelledAt && !SATISFIED_STATES.includes(state) && state !== 'superseded') {
      state = 'cancelled'
    }
    states.set(id, state)
  }
  return states
}

export function liveNodes(record, states) {
  return record.nodes.filter((node) => states.get(node.id) !== 'superseded')
}

/** Failed or blocked nodes no accepted repair resolves, in record order. */
export function openFailures(record, states) {
  return record.nodes
    .filter((node) => FAILED_STATES.has(states.get(node.id)))
    .map((node) => node.id)
}

/** `done`, `cancelled`, `running`, `needs_repair` (failures, a cycle left) or `stopped` (none left). */
export function graphState(record, states) {
  if (record.cancelledAt) {
    return 'cancelled'
  }
  const live = liveNodes(record, states)
  if (live.every((node) => SATISFIED_STATES.includes(states.get(node.id)))) {
    return 'done'
  }
  if (live.some((node) => ['ready', ...OPEN_STATES].includes(states.get(node.id)))) {
    return 'running'
  }
  const failures = openFailures(record, states)
  return failures.some((id) => cyclesLeft(record, id) > 0) ? 'needs_repair' : 'stopped'
}

function ancestors(id, parents) {
  const found = new Set()
  const frontier = [...(parents.get(id) ?? [])]
  while (frontier.length) {
    const current = frontier.pop()
    if (!found.has(current)) {
      found.add(current)
      frontier.push(...(parents.get(current) ?? []))
    }
  }
  return found
}

/** The criteria statuses of the newest accepted verify attempt naming each criterion. */
export function criteriaStatuses(record, states, { acceptedOnly = true } = {}) {
  const reads = []
  record.nodes.forEach((node, order) => {
    if (node.kind !== 'verify' || states.get(node.id) === 'superseded') {
      return
    }
    if (acceptedOnly && states.get(node.id) !== 'accepted') {
      return
    }
    const last = lastAttempt(node)
    if (last?.criteria && typeof last.criteria === 'object') {
      reads.push([ms(last.settledAt) || 0, order, last.criteria])
    }
  })
  const found = {}
  for (const [, , statuses] of reads.sort(
    (left, right) => left[0] - right[0] || left[1] - right[1]
  )) {
    for (const [id, status] of Object.entries(statuses)) {
      if (CRITERION_STATUSES.includes(status?.status ?? status)) {
        found[id] = status
      }
    }
  }
  return found
}

/**
 * The goal verdict and its reason codes, apart from the graph state: a `done` graph may be
 * `unverified`. Read from records only, never from a worker's own words.
 */
export function goalVerdict(record, states) {
  const live = liveNodes(record, states)
  const checks = live.filter((node) => node.kind === 'verify')
  const failed = checks
    .filter((node) => FAILED_STATES.has(states.get(node.id)))
    .map((node) => node.id)
  if (failed.length) {
    return ['verify_failed', [`verify_failed:${failed.join(',')}`]]
  }
  if (!checks.length) {
    return ['unverified', ['no_verification_node']]
  }
  const reasons = []
  const passed = checks.filter((node) => states.get(node.id) === 'accepted')
  const open = checks.filter((node) => !passed.includes(node)).map((node) => node.id)
  if (open.length) {
    reasons.push(`verification_open:${open.join(',')}`)
  }
  const parents = new Map(record.nodes.map((node) => [node.id, node.dependsOn]))
  const covered = new Set(passed.flatMap((node) => [...ancestors(node.id, parents)]))
  const producers = live.filter(
    (node) =>
      node.kind !== 'verify' &&
      node.kind !== 'audit' &&
      !node.human &&
      (node.run || node.writeScope.length)
  )
  const misses = producers
    .filter((node) => !covered.has(node.id) && !covered.has(repairRoot(node) ?? ''))
    .map((node) => node.id)
  if (misses.length) {
    reasons.push(`verification_misses:${misses.join(',')}`)
  }
  const ids = [...new Set(checks.flatMap((node) => node.criteria ?? []))]
  const found = criteriaStatuses(record, states)
  const statusOf = (id) => found[id]?.status ?? found[id]
  const unmet = ids.filter((id) => statusOf(id) === 'unmet')
  const unseen = ids.filter((id) => !['met', 'unmet'].includes(statusOf(id)))
  if (unmet.length) {
    reasons.push(`criteria_unmet:${unmet.join(',')}`)
  }
  if (unseen.length) {
    reasons.push(`criteria_unobserved:${unseen.join(',')}`)
  }
  return reasons.length ? ['unverified', reasons] : ['verified', []]
}

/** Open, worker-run nodes with no progress past the stuck mark, oldest first: [id, seconds]. */
export function stuckNodes(record, states, now, { stuckAfterSeconds = STUCK_AFTER_SECONDS } = {}) {
  if (record.cancelledAt || stuckAfterSeconds <= 0) {
    return []
  }
  const found = []
  for (const node of record.nodes) {
    const last = lastAttempt(node)
    if (states.get(node.id) !== 'running' || !last) {
      continue
    }
    const since = Math.max(ms(last.startedAt) || 0, ms(last.progressAt) || 0)
    const age = (now.getTime() - since) / 1000
    if (age > stuckAfterSeconds) {
      found.push([node.id, Math.round(age)])
    }
  }
  return found.sort((left, right) => right[1] - left[1] || (left[0] < right[0] ? -1 : 1))
}

/** `9h 12m`, `45m`, `1h`: whole minutes, never under one. */
export function ageText(seconds) {
  const minutes = Math.max(1, Math.floor(seconds / 60))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) {
    return `${minutes}m`
  }
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}

export function graphTopology(record, states) {
  const live = liveNodes(record, states)
  const ids = live.map((node) => node.id)
  const parents = new Map(
    live.map((node) => [node.id, node.dependsOn.filter((id) => ids.includes(id))])
  )
  return {
    layers: dagCore.layers(ids, parents) ?? [],
    criticalPath: dagCore.criticalPath(ids, parents),
    bottlenecks: dagCore.bottlenecks(ids, parents)
  }
}

export function graphCounts(record, states) {
  const live = liveNodes(record, states)
  const count = (wanted) => live.filter((node) => wanted.includes(states.get(node.id))).length
  return {
    total: live.length,
    done: count(SATISFIED_STATES),
    running: count(['running']),
    waitingPerson: count(['waiting_person']),
    ready: count(['ready']),
    failed: openFailures(record, states).length,
    cancelled: count(['cancelled'])
  }
}

function nodeView(node, state, layer, critical, stuck) {
  const last = lastAttempt(node)
  return {
    id: node.id,
    label: node.label ?? null,
    kind: node.kind,
    category: node.category,
    state,
    human: node.human,
    gpu: node.gpu,
    server: node.server ?? null,
    dependsOn: node.dependsOn,
    writeScope: node.writeScope,
    origin: node.origin,
    layer,
    critical,
    stuckSeconds: stuck ?? null,
    attempts: node.attempts.length,
    reason: last?.settledAt ? (last.reason ?? null) : null,
    startedAt: last?.startedAt ?? null,
    settledAt: last?.settledAt ?? null,
    workerSessionId: last?.worker?.sessionId ?? null,
    workerAgent: last?.worker?.agent ?? null,
    // Every attempt's worker chat, so the app can keep them out of the person's own chat list.
    workerSessionIds: node.attempts.map((attempt) => attempt.worker?.sessionId).filter(Boolean),
    run: last?.run ?? null,
    criteria: node.kind === 'verify' ? (last?.criteria ?? null) : null,
    prompt: node.prompt
  }
}

/** The graph as the CLI, the RPC list, the panel and the chat card show it. */
export function graphView(record, now) {
  const states = deriveStates(record)
  const topology = graphTopology(record, states)
  const layerOf = new Map(topology.layers.flatMap((ids, index) => ids.map((id) => [id, index])))
  const critical = new Set(topology.criticalPath)
  const stuck = new Map(stuckNodes(record, states, now))
  const [verdict, reasons] = goalVerdict(record, states)
  return {
    schema: record.schema,
    id: record.id,
    name: record.name,
    goal: record.goal,
    state: graphState(record, states),
    verdict,
    verdictReasons: reasons,
    owner: record.owner?.sessionId ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    cancelledAt: record.cancelledAt ?? null,
    revision: record.revision,
    counts: graphCounts(record, states),
    lint: record.lint ?? [],
    repairsLeft: Object.fromEntries(
      openFailures(record, states).map((id) => [id, cyclesLeft(record, id)])
    ),
    extendsLeft: Math.max(0, MAX_EXTEND_ROUNDS - (record.extends?.length ?? 0)),
    topology,
    nodes: record.nodes.map((node) =>
      nodeView(
        node,
        states.get(node.id),
        layerOf.get(node.id) ?? null,
        critical.has(node.id),
        stuck.get(node.id)
      )
    )
  }
}
