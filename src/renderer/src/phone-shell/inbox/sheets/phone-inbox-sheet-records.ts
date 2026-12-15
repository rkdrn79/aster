import {
  researchProposalListSchema,
  type ResearchProposal
} from '../../../../../shared/research/research-proposals'
import {
  researchMemoryListSchema,
  type ResearchMemoryRecord
} from '../../../../../shared/research/research-memory'
import type {
  GraphNodeView,
  GraphView
} from '../../../../../research-harness/research-graph-state.mjs'
import type { PhoneInboxHostApi } from '../phone-inbox-host-api'
import type { PhoneInboxEntry } from '../phone-inbox-model'

// What the kinds' sheets read about the record behind an item. Each loader is one call on the
// item's own server with the workspace named by selector, and answers null when the record is gone.

export const workspaceSelector = (entry: PhoneInboxEntry): string => `id:${entry.item.worktreeId}`

/** The proposal behind a proposal, placement or mirror item, whatever state it is in now. */
export async function loadInboxProposal(
  api: PhoneInboxHostApi,
  entry: PhoneInboxEntry
): Promise<ResearchProposal | null> {
  const { item } = entry
  if (item.kind !== 'proposal' && item.kind !== 'placement' && item.kind !== 'mirror') {
    return null
  }
  const answer = await api.call<unknown>(entry.hostId, 'researchProposals.list', {
    worktree: workspaceSelector(entry),
    experiment: item.ref.experiment,
    state: 'all'
  })
  const { proposals } = researchProposalListSchema.parse(answer)
  return proposals.find((proposal) => proposal.id === item.ref.proposal) ?? null
}

export type InboxMemoryRecord = {
  record: ResearchMemoryRecord
  /** The remembered record this candidate would replace, when the list holds it. */
  replaced: ResearchMemoryRecord | null
}

/** The memory candidate still waiting, with the record it corrects. */
export async function loadInboxMemory(
  api: PhoneInboxHostApi,
  entry: PhoneInboxEntry
): Promise<InboxMemoryRecord | null> {
  const { item } = entry
  if (item.kind !== 'memory') {
    return null
  }
  // Why current: it lists the pending candidates and the remembered records they may replace.
  const answer = await api.call<unknown>(entry.hostId, 'researchMemory.list', {
    worktree: workspaceSelector(entry),
    view: 'current'
  })
  const { records } = researchMemoryListSchema.parse(answer)
  const record = records.find((entry) => entry.id === item.ref.memory && entry.state === 'pending')
  if (!record) {
    return null
  }
  const replaced = record.replaces ? records.find((other) => other.id === record.replaces) : null
  return { record, replaced: replaced ?? null }
}

export type InboxGraphNode = {
  graph: Pick<GraphView, 'id' | 'name'>
  node: GraphNodeView
  /** The steps that wait on this one. */
  next: string[]
}

/** A graph's step with the steps after it, read from the server that runs the graph. */
export async function loadInboxGraphNode(
  api: PhoneInboxHostApi,
  entry: PhoneInboxEntry
): Promise<InboxGraphNode | null> {
  const { item } = entry
  if (item.kind !== 'graph-node' && item.kind !== 'graph-stuck') {
    return null
  }
  const answer = await api.call<{ graphs?: GraphView[] }>(entry.hostId, 'researchGraph.list', {
    worktree: workspaceSelector(entry),
    id: item.ref.graph
  })
  const graph = (Array.isArray(answer.graphs) ? answer.graphs : []).find(
    (candidate) => candidate.id === item.ref.graph
  )
  const node = graph?.nodes.find((candidate) => candidate.id === item.ref.node)
  if (!graph || !node) {
    return null
  }
  return {
    graph: { id: graph.id, name: graph.name },
    node,
    next: graph.nodes.filter((other) => other.dependsOn.includes(node.id)).map((other) => other.id)
  }
}
