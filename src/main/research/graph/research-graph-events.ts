import type { GraphRecord } from '../../../research-harness/research-graph-schema.mjs'
import {
  ageText,
  cyclesLeft,
  deriveStates,
  goalVerdict,
  graphState,
  lastAttempt
} from '../../../research-harness/research-graph-state.mjs'
import type {
  ResearchGraphEvent,
  ResearchGraphSchedule
} from '../../../shared/research/research-graph-schedule'

// What changed in a graph since the last pass, as events for its chat: failures, stuck nodes and
// the end need attention; a node that passed only rides along in the next wake-up.

const SATISFIED = new Set(['accepted', 'repaired'])
const FAILED = new Set(['failed', 'blocked'])

function event(
  kind: ResearchGraphEvent['kind'],
  id: string,
  node: string | null,
  text: string,
  attention: boolean,
  now: Date
): ResearchGraphEvent {
  return { id, at: now.toISOString(), kind, node, text: text.slice(0, 600), attention }
}

function stuckHint(record: GraphRecord, nodeId: string): string {
  const node = record.nodes.find((item) => item.id === nodeId)
  const last = node ? lastAttempt(node) : null
  if (last?.lane === 'run') {
    return `check it with aster research status --run ${last.run}; cancel it with aster research graph cancel ${record.id} --node ${nodeId} if it is hung`
  }
  return `its worker chat is ${last?.worker?.sessionId ?? 'unknown'}; open it from the Graph panel, or cancel and retry the node`
}

/**
 * The events since the last pass, from each node's state then and now, and the new `seen` map.
 * `stuckFlagged` are the nodes this pass marked stuck.
 */
export function graphEvents(
  schedule: Pick<ResearchGraphSchedule, 'seen' | 'seenGraph'>,
  record: GraphRecord,
  now: Date,
  stuckFlagged: readonly string[]
): { events: ResearchGraphEvent[]; seen: Record<string, string>; seenGraph: string } {
  const states = deriveStates(record)
  const state = graphState(record, states)
  const events: ResearchGraphEvent[] = []
  for (const node of record.nodes) {
    const before = schedule.seen[node.id] ?? 'pending'
    const after = states.get(node.id) ?? 'pending'
    const attempt = node.attempts.length
    if (before === after) {
      continue
    }
    const last = lastAttempt(node)
    if (SATISFIED.has(after) && !SATISFIED.has(before)) {
      const what = last?.run
        ? ` (Run ${last.run})`
        : last?.criteria
          ? ` (${criteriaText(last.criteria)})`
          : ''
      events.push(
        event(
          'node_done',
          `${node.id}:${attempt}:done`,
          node.id,
          `${node.id} done${what}`,
          false,
          now
        )
      )
    } else if (FAILED.has(after)) {
      const left = cyclesLeft(record, node.id)
      const next =
        left > 0
          ? `${left} repair${left === 1 ? '' : 's'} left: aster research graph repair ${record.id} --node ${node.id} [--file nodes.json]`
          : 'no repairs left; tell the person or cancel the graph'
      events.push(
        event(
          'node_failed',
          `${node.id}:${attempt}:failed`,
          node.id,
          `${node.id} failed: ${last?.reason ?? 'no reason recorded'}. ${next}`,
          true,
          now
        )
      )
    } else if (after === 'waiting_person') {
      events.push(
        event(
          'person_waiting',
          `${node.id}:${attempt}:person`,
          node.id,
          `${node.id} waits on the person's card in the chat`,
          false,
          now
        )
      )
    }
  }
  for (const nodeId of stuckFlagged) {
    const node = record.nodes.find((item) => item.id === nodeId)
    const last = node ? lastAttempt(node) : null
    const age = last ? (now.getTime() - Date.parse(last.progressAt ?? last.startedAt)) / 1000 : 0
    events.push(
      event(
        'node_stuck',
        `${nodeId}:${node?.attempts.length ?? 0}:stuck`,
        nodeId,
        `${nodeId} has made no progress for ${ageText(age)}: ${stuckHint(record, nodeId)}`,
        true,
        now
      )
    )
  }
  if (state !== schedule.seenGraph) {
    const round = `${record.revision}`
    if (state === 'done') {
      const [verdict, reasons] = goalVerdict(record, states)
      events.push(
        event(
          'graph_done',
          `graph:${round}:done`,
          null,
          `graph done · verdict ${verdict}${reasons.length ? ` (${reasons.join('; ')})` : ''}. Report: aster research graph report ${record.id}`,
          true,
          now
        )
      )
    } else if (state === 'stopped') {
      events.push(
        event(
          'graph_stopped',
          `graph:${round}:stopped`,
          null,
          'graph stopped: a failed node has no repairs left',
          true,
          now
        )
      )
    } else if (state === 'cancelled') {
      events.push(
        event('graph_cancelled', `graph:${round}:cancelled`, null, 'graph cancelled', true, now)
      )
    }
  }
  return { events, seen: Object.fromEntries(states), seenGraph: state }
}

function criteriaText(criteria: Record<string, { status: string }>): string {
  const entries = Object.entries(criteria)
  const met = entries.filter(([, read]) => read.status === 'met').length
  return `${met}/${entries.length} criteria met`
}

/** Adds events not already queued (same id). */
export function queueGraphEvents(
  pending: readonly ResearchGraphEvent[],
  events: readonly ResearchGraphEvent[]
): ResearchGraphEvent[] {
  const known = new Set(pending.map((item) => item.id))
  return [...pending, ...events.filter((item) => !known.has(item.id))].slice(-200)
}
