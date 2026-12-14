import type {
  GraphAttempt,
  GraphCriterionRead,
  GraphNode,
  GraphRecord,
  GraphVerdict
} from './research-graph-schema.mjs'

export type GraphNodeState =
  | 'pending'
  | 'ready'
  | 'running'
  | 'waiting_person'
  | 'accepted'
  | 'repaired'
  | 'failed'
  | 'blocked'
  | 'cancelled'
  | 'superseded'

export type GraphState = 'done' | 'cancelled' | 'running' | 'needs_repair' | 'stopped'

export const SATISFIED_STATES: readonly GraphNodeState[]
export const OPEN_STATES: readonly GraphNodeState[]

export function lastAttempt(node: GraphNode): GraphAttempt | null
export function repairRoot(node: GraphNode): string | null
export function cyclesLeft(record: GraphRecord, nodeId: string): number
export function deriveStates(record: GraphRecord): Map<string, GraphNodeState>
export function liveNodes(record: GraphRecord, states: Map<string, GraphNodeState>): GraphNode[]
export function openFailures(record: GraphRecord, states: Map<string, GraphNodeState>): string[]
export function graphState(record: GraphRecord, states: Map<string, GraphNodeState>): GraphState
export function criteriaStatuses(
  record: GraphRecord,
  states: Map<string, GraphNodeState>,
  options?: { acceptedOnly?: boolean }
): Record<string, GraphCriterionRead>
export function goalVerdict(
  record: GraphRecord,
  states: Map<string, GraphNodeState>
): [GraphVerdict, string[]]
export function stuckNodes(
  record: GraphRecord,
  states: Map<string, GraphNodeState>,
  now: Date,
  options?: { stuckAfterSeconds?: number }
): [string, number][]
export function ageText(seconds: number): string
export function graphTopology(
  record: GraphRecord,
  states: Map<string, GraphNodeState>
): { layers: string[][]; criticalPath: string[]; bottlenecks: [string, number][] }
export function graphCounts(
  record: GraphRecord,
  states: Map<string, GraphNodeState>
): {
  total: number
  done: number
  running: number
  waitingPerson: number
  ready: number
  failed: number
  cancelled: number
}

export type GraphNodeView = {
  id: string
  label: string | null
  kind: GraphNode['kind']
  category: string | null
  state: GraphNodeState
  human: boolean
  gpu: number
  server: string | null
  dependsOn: string[]
  writeScope: string[]
  origin: string
  layer: number | null
  critical: boolean
  stuckSeconds: number | null
  attempts: number
  reason: string | null
  startedAt: string | null
  settledAt: string | null
  workerSessionId: string | null
  workerAgent: string | null
  workerSessionIds: string[]
  run: string | null
  criteria: Record<string, GraphCriterionRead> | null
  prompt: string
}

export type GraphView = {
  schema: 'aster_graph/v1'
  id: string
  name: string
  goal: string
  state: GraphState
  verdict: GraphVerdict
  verdictReasons: string[]
  owner: string | null
  createdAt: string
  updatedAt: string
  cancelledAt: string | null
  revision: number
  counts: ReturnType<typeof graphCounts>
  lint: string[]
  repairsLeft: Record<string, number>
  extendsLeft: number
  topology: ReturnType<typeof graphTopology>
  nodes: GraphNodeView[]
}

export function graphView(record: GraphRecord, now: Date): GraphView
