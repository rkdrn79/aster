// Where a research graph node's worker finds its write scope: one small file per worker chat,
// `<userData>/research/graph-scopes/<agent session id>.json`. The host writes it when the worker
// starts and removes it when the node settles; the agent-hook runtime reads it through
// `ORCA_USER_DATA_PATH` and `ORCA_AGENT_SESSION_ID`, which every structured chat child carries.
// Dependency-free on purpose: the hook bundle imports it.

export const RESEARCH_GRAPH_SCOPE_SCHEMA = 'aster_graph_scope/v1'
export const RESEARCH_GRAPH_SCOPES_SEGMENTS = ['research', 'graph-scopes'] as const

export type ResearchGraphScopeFile = {
  schema: typeof RESEARCH_GRAPH_SCOPE_SCHEMA
  /** The project root, absolute; scope entries are relative to it. */
  project: string
  graphId: string
  nodeId: string
  writeScope: string[]
  /** The node's own handoff file, always writable. */
  handoff: string
}

export function researchGraphScopeFileName(sessionId: string): string {
  return `${sessionId.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 160)}.json`
}

export function parseResearchGraphScopeFile(value: unknown): ResearchGraphScopeFile | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const file: Record<string, unknown> = { ...value }
  const strings = (items: unknown): items is string[] =>
    Array.isArray(items) && items.every((item) => typeof item === 'string')
  if (
    file.schema !== RESEARCH_GRAPH_SCOPE_SCHEMA ||
    typeof file.project !== 'string' ||
    typeof file.graphId !== 'string' ||
    typeof file.nodeId !== 'string' ||
    typeof file.handoff !== 'string' ||
    !strings(file.writeScope)
  ) {
    return null
  }
  return {
    schema: RESEARCH_GRAPH_SCOPE_SCHEMA,
    project: file.project,
    graphId: file.graphId,
    nodeId: file.nodeId,
    writeScope: file.writeScope,
    handoff: file.handoff
  }
}
