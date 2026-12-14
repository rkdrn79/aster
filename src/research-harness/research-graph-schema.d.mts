import type { ModelWorkCategory } from './research-model-chains.mjs'

export const GRAPH_SCHEMA: 'aster_graph/v1'
export const GRAPH_NODE_KINDS: readonly ['run', 'analysis', 'write', 'figure', 'audit', 'verify']
export type GraphNodeKind = (typeof GRAPH_NODE_KINDS)[number]
export const AGENT_NODE_KINDS: readonly ['analysis', 'write', 'figure', 'audit']
export const MAX_NODES: 24
export const MAX_PROMPT_CHARS: number
export const MAX_LABEL_CHARS: number
export const MAX_NAME_CHARS: number
export const MAX_GOAL_CHARS: number
export const MAX_SCOPE_ENTRIES: number
export const MAX_SCOPE_CHARS: number
export const OVERLAPS_NAMED: number
export const MAX_REASON_CHARS: number
export const MAX_CRITERIA: number
export const MAX_REPAIR_CYCLES: 2
export const MAX_EXTEND_ROUNDS: 2
export const MAX_PROVIDER_RETRIES: number
export const STUCK_AFTER_SECONDS: 3600
export const PROMPT_MARKERS: readonly string[]
export const SERIAL_GRAPH_NODES: number
export const SERIAL_GRAPH_SHARE: number
export const JUDGEMENT_GRAPH_NODES: number
export const VERDICTS: readonly ['verified', 'unverified', 'verify_failed']
export type GraphVerdict = (typeof VERDICTS)[number]
export const CRITERION_STATUSES: readonly ['met', 'unmet', 'unobserved']
export type CriterionStatus = (typeof CRITERION_STATUSES)[number]
export const DEFAULT_AGENT_SLOTS: 3
export const MAX_AGENT_SLOTS: number
export const MAX_GPUS_PER_NODE: number
export const DEFAULT_NODE_CATEGORY: Readonly<Record<GraphNodeKind, ModelWorkCategory | null>>
export const GRAPH_ID: RegExp

export type GraphCriterionRead = { status: CriterionStatus; reasons: string[] }

/** How an attempt runs: a Run, an Aster-launched agent, a verify check, the person, or by hand. */
export type GraphAttemptLane = 'run' | 'agent' | 'verify' | 'person' | 'manual'

export type GraphAttempt = {
  n: number
  startedAt: string
  lane?: GraphAttemptLane
  settledAt?: string
  outcome?: 'accepted' | 'failed' | 'blocked' | 'retry' | 'cancelled'
  reason?: string | null
  by?: string
  decision?: 'approved' | 'rejected'
  run?: string
  runId?: string
  pid?: number | null
  awaiting?: string | null
  awaitingCheckedAt?: string
  worker?: { sessionId: string; agent: string; model: string | null } | null
  routeAttempt?: number
  provider?: string
  progressAt?: string
  stuckAt?: string
  failureSeenAt?: string | null
  missingSince?: string | null
  token?: string
  deterministic?: { id: string; status: CriterionStatus; reasons: string[] }[]
  criteria?: Record<string, GraphCriterionRead>
  [key: string]: unknown
}

export type GraphRunSpec = {
  experiment: string
  command: string
  name?: string
  time?: string
  cwd?: string
}

export type GraphNode = {
  id: string
  label?: string
  kind: GraphNodeKind
  category: ModelWorkCategory | null
  prompt: string
  dependsOn: string[]
  writeScope: string[]
  gpu: number
  human: boolean
  server?: string
  run?: GraphRunSpec
  criteria?: string[]
  prose?: boolean
  origin: string
  attempts: GraphAttempt[]
  reoffer?: { at: string; by: string; repair?: number }
  cancelledAt?: string
}

export type GraphOwner = {
  provider: string | null
  sessionId: string | null
  terminalHandle: string | null
  paneKey: string | null
  providerSessionId?: string | null
}

export type GraphRecord = {
  schema: 'aster_graph/v1'
  id: string
  name: string
  goal: string
  experiment: string | null
  agentSlots: number
  createdAt: string
  updatedAt: string
  revision: number
  owner: GraphOwner | null
  cancelledAt: string | null
  cancelReason?: string | null
  lint: string[]
  repairs: Record<string, string[][]>
  extends: string[][]
  nodes: GraphNode[]
}

export function refuse(code: string, message: string): Error
export function validatedNode(
  raw: unknown,
  options?: { origin?: string; graphExperiment?: string | null }
): GraphNode
export function markerlessNodes(nodes: readonly GraphNode[]): string[]
export function requireGraph(
  nodes: readonly GraphNode[],
  options?: {
    editable?: Iterable<string> | null
    involving?: Iterable<string>
    before?: Record<string, string[]>
  }
): void
export function requirePromptMarkers(nodes: readonly GraphNode[]): void
export function buildChain(nodes: readonly GraphNode[]): [number, number]
export function lint(nodes: readonly GraphNode[], options?: { defining?: boolean }): string[]
export function reasonText(value: unknown): string | null
