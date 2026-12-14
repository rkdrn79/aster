import type {
  GraphAttempt,
  GraphNode,
  GraphRecord
} from '../../../research-harness/research-graph-schema.mjs'
import { AGENT_NODE_KINDS } from '../../../research-harness/research-graph-schema.mjs'
import { deriveStates, lastAttempt } from '../../../research-harness/research-graph-state.mjs'
import type { CriterionResult } from '../../../research-harness/research-graph-verify.mjs'
import type { ModelWorkCategory } from '../../../shared/model-work-categories'

// What one pass over a research graph needs from its host, and the limits it keeps. The pass itself
// is in research-graph-advance.ts (settle, flag) and research-graph-dispatch.ts (start).

/** A Run that has not shown up this long after its launch is lost. */
export const LAUNCH_GRACE_MS = 10 * 60_000
/** An agent the host no longer knows of this long is lost. */
export const WORKER_LOST_MS = 10 * 60_000
/** A failed turn waits this long for the O3 fallback to continue the chat on the next model. */
export const FAILURE_SETTLE_MS = 30_000
/** A Run waiting on the person's placement card is asked again at most this often. */
export const PLACEMENT_RECHECK_MS = 60_000
/** Launch tries per agent node per pass: the O3 chain's next entries, then the other provider. */
export const MAX_LAUNCH_TRIES = 3

export type GraphRunLaunch =
  /** `ref` when the Run got another id than asked (a Run sent to another server). */
  | { state: 'launched'; pid: number | null; ref?: string }
  | { state: 'awaiting'; detail: string }
  | { state: 'failed'; reason: string }

export type GraphRunCheck = {
  state: 'running' | 'succeeded' | 'failed' | 'cancelled' | 'missing'
  progressAt: string | null
  reason: string | null
}

export type GraphRunCheckInput = {
  project: string
  graphId: string
  nodeId: string
  ref: string
  pid: number | null
  startedAt: string
}

export type GraphAgentLaunch =
  | { ok: true; sessionId: string; agent: string; model: string | null }
  | { ok: false; reason: string; providerError: boolean }

export type GraphAgentCheck = {
  state: 'working' | 'idle' | 'missing'
  /** The last turn's verdict while idle: success, failure, cancellation, ... */
  outcome: string | null
}

export type GraphAgentLaunchInput = {
  project: string
  graphId: string
  nodeId: string
  /** The worker chat's id, chosen before it starts (the scheduler records it first). */
  sessionId: string
  category: ModelWorkCategory
  provider: 'claude' | 'codex'
  routeAttempt: number
  label: string
  /** Builds the task for the provider that actually starts. */
  prompt: (provider: string) => string
}

export type ResearchGraphAdvanceDeps = {
  readGraph(project: string, id: string): Promise<GraphRecord>
  updateGraph<T>(
    project: string,
    id: string,
    change: (record: GraphRecord) => T
  ): Promise<{ record: GraphRecord; result: Awaited<T> }>
  launchRun(input: {
    project: string
    graphId: string
    node: GraphNode
    runId: string
  }): Promise<GraphRunLaunch>
  checkRun(input: GraphRunCheckInput): Promise<GraphRunCheck>
  launchAgent(input: GraphAgentLaunchInput): Promise<GraphAgentLaunch>
  checkAgent(sessionId: string): Promise<GraphAgentCheck>
  readText(path: string): Promise<string | null>
  checkCriteria(project: string, criteria: readonly string[]): Promise<CriterionResult[]>
  setScope(
    sessionId: string,
    scope: {
      project: string
      graphId: string
      nodeId: string
      writeScope: string[]
      handoff: string
    }
  ): Promise<void>
  clearScope(sessionId: string): Promise<void>
}

/** Slots one pass shares across every graph on this host. */
export type GraphPassBudget = {
  agentFree: number
  gpuFree: Map<string, number | null>
  gpuOpen: Map<string, number>
  gpuStatus: (server: string | null) => Promise<number | null>
}

export type GraphAdvanceResult = {
  record: GraphRecord
  stuckFlagged: string[]
  waitingFor: { node: string; resource: 'agent' | 'gpu' }[]
}

export const serverKey = (server: string | null | undefined): string => server ?? ''

export function agentProvider(record: GraphRecord): 'claude' | 'codex' {
  return record.owner?.provider === 'codex' ? 'codex' : 'claude'
}

export function otherProvider(provider: 'claude' | 'codex'): 'claude' | 'codex' {
  return provider === 'claude' ? 'codex' : 'claude'
}

export function isAgentNode(node: GraphNode): boolean {
  return AGENT_NODE_KINDS.some((kind) => kind === node.kind) && !node.human
}

/** Open agent lanes (agent nodes and verify reviews) across a set of graphs. */
export function openAgentAttempts(record: GraphRecord): number {
  const states = deriveStates(record)
  return record.nodes.filter((node) => {
    const lane = lastAttempt(node)?.lane
    return states.get(node.id) === 'running' && (lane === 'agent' || lane === 'verify')
  }).length
}

/** GPUs held by this host's open Run nodes, per server. */
export function openGpus(record: GraphRecord): Map<string, number> {
  const states = deriveStates(record)
  const held = new Map<string, number>()
  for (const node of record.nodes) {
    if (states.get(node.id) === 'running' && lastAttempt(node)?.lane === 'run' && node.gpu) {
      held.set(serverKey(node.server), (held.get(serverKey(node.server)) ?? 0) + node.gpu)
    }
  }
  return held
}

export function errorText(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 200)
}

/** What the dispatch step uses of a pass in progress. */
export type GraphAdvanceContext = {
  readonly deps: ResearchGraphAdvanceDeps
  readonly project: string
  readonly now: Date
  readonly budget: GraphPassBudget
  readonly waitingFor: GraphAdvanceResult['waitingFor']
  readonly record: GraphRecord
  change<T>(change: (record: GraphRecord) => T): Promise<T | null>
  settle(
    nodeId: string,
    outcome: 'accepted' | 'failed' | 'retry',
    reason: string | null,
    extra?: Partial<GraphAttempt>
  ): Promise<unknown>
  note(nodeId: string, fields: Partial<GraphAttempt>): Promise<unknown>
  afterRunLaunch(nodeId: string, launched: GraphRunLaunch): Promise<void>
}
