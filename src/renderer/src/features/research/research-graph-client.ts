import { translate } from '@/i18n/i18n'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { structuredAgentSessionTargetForHost } from '@/runtime/structured-agent-session-owner'
import type {
  GraphNodeState,
  GraphState,
  GraphView
} from '../../../../research-harness/research-graph-state.mjs'
import type {
  GraphNodeKind,
  GraphVerdict
} from '../../../../research-harness/research-graph-schema.mjs'

// Research graphs live on the host that owns the project (orcad or this desktop), which also runs
// them; the panel and the chat cards read and act on them through `researchGraph.*` there.

export type ResearchGraphScope = { hostId: string; workspaceId: string }

function target(scope: ResearchGraphScope) {
  const found = structuredAgentSessionTargetForHost(scope.hostId)
  if (!found) {
    throw new Error(translate('research.graph.noHost', 'The project’s host is not connected.'))
  }
  return found
}

type GraphChange = { graph: GraphView }

export async function listResearchGraphs(scope: ResearchGraphScope): Promise<GraphView[]> {
  const result = await callRuntimeRpc<{ graphs?: GraphView[] }>(
    target(scope),
    'researchGraph.list',
    { worktree: `id:${scope.workspaceId}` }
  )
  return Array.isArray(result.graphs) ? result.graphs : []
}

export async function decideResearchGraphNode(
  scope: ResearchGraphScope,
  input: { graph: string; node: string; decision: 'approved' | 'rejected'; note: string | null }
): Promise<GraphView> {
  const result = await callRuntimeRpc<GraphChange>(target(scope), 'researchGraph.decide', {
    worktree: `id:${scope.workspaceId}`,
    id: input.graph,
    node: input.node,
    decision: input.decision,
    note: input.note
  })
  return result.graph
}

export async function retryResearchGraphNode(
  scope: ResearchGraphScope,
  input: { graph: string; node: string }
): Promise<GraphView> {
  const result = await callRuntimeRpc<GraphChange>(target(scope), 'researchGraph.retry', {
    worktree: `id:${scope.workspaceId}`,
    id: input.graph,
    node: input.node
  })
  return result.graph
}

export async function cancelResearchGraphNode(
  scope: ResearchGraphScope,
  input: { graph: string; node: string }
): Promise<GraphView> {
  const result = await callRuntimeRpc<GraphChange>(target(scope), 'researchGraph.cancel', {
    worktree: `id:${scope.workspaceId}`,
    id: input.graph,
    node: input.node,
    reason: null
  })
  return result.graph
}

/** Status dots, the Run status line's tones: alive, done and quiet, needs someone, broken. */
export const GRAPH_NODE_DOT: Record<GraphNodeState, string> = {
  pending: 'bg-muted-foreground/30',
  ready: 'border border-muted-foreground',
  running: 'bg-status-success',
  waiting_person: 'bg-status-warning',
  accepted: 'bg-muted-foreground/50',
  repaired: 'bg-muted-foreground/50',
  failed: 'bg-destructive',
  blocked: 'bg-destructive',
  cancelled: 'bg-muted-foreground/20',
  superseded: 'bg-muted-foreground/20'
}

export function graphNodeStateLabel(state: GraphNodeState): string {
  switch (state) {
    case 'pending':
      return translate('research.graph.node.pending', 'Waiting')
    case 'ready':
      return translate('research.graph.node.ready', 'Ready')
    case 'running':
      return translate('research.graph.node.running', 'Running')
    case 'waiting_person':
      return translate('research.graph.node.waitingPerson', 'Needs you')
    case 'accepted':
      return translate('research.graph.node.accepted', 'Done')
    case 'repaired':
      return translate('research.graph.node.repaired', 'Repaired')
    case 'failed':
      return translate('research.graph.node.failed', 'Failed')
    case 'blocked':
      return translate('research.graph.node.blocked', 'Blocked')
    case 'cancelled':
      return translate('research.graph.node.cancelled', 'Cancelled')
    case 'superseded':
      return translate('research.graph.node.superseded', 'Replaced')
  }
}

export function graphStateLabel(state: GraphState): string {
  switch (state) {
    case 'running':
      return translate('research.graph.state.running', 'Running')
    case 'done':
      return translate('research.graph.state.done', 'Done')
    case 'needs_repair':
      return translate('research.graph.state.needsRepair', 'Needs repair')
    case 'stopped':
      return translate('research.graph.state.stopped', 'Stopped')
    case 'cancelled':
      return translate('research.graph.state.cancelled', 'Cancelled')
  }
}

export function graphVerdictLabel(verdict: GraphVerdict): string {
  switch (verdict) {
    case 'verified':
      return translate('research.graph.verdict.verified', 'Verified')
    case 'unverified':
      return translate('research.graph.verdict.unverified', 'Not verified')
    case 'verify_failed':
      return translate('research.graph.verdict.verifyFailed', 'Verify failed')
  }
}

export function graphNodeKindLabel(kind: GraphNodeKind): string {
  switch (kind) {
    case 'run':
      return translate('research.graph.kind.run', 'Run')
    case 'analysis':
      return translate('research.graph.kind.analysis', 'Analysis')
    case 'write':
      return translate('research.graph.kind.write', 'Writing')
    case 'figure':
      return translate('research.graph.kind.figure', 'Figure')
    case 'audit':
      return translate('research.graph.kind.audit', 'Audit')
    case 'verify':
      return translate('research.graph.kind.verify', 'Verify')
  }
}

/** `1h 5m`, `45m`: whole minutes, never under one. */
export function graphAgeText(seconds: number): string {
  const minutes = Math.max(1, Math.floor(seconds / 60))
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ''}` : `${minutes}m`
}
