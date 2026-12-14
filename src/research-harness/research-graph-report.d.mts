import type { GraphNode, GraphRecord } from './research-graph-schema.mjs'
import type { GraphView } from './research-graph-state.mjs'

export function graphSummaryText(view: GraphView): string
export function graphCriterionLines(view: GraphView): string[]
export function graphReport(
  project: string,
  view: GraphView,
  options?: { maxChars?: number; now?: Date }
): Promise<{ markdown: string; graph: GraphView; criteria: string[] }>
export function nodeTask(input: {
  graph: Pick<GraphRecord, 'id' | 'name' | 'goal'>
  node: GraphNode
  provider: string
  handoff: string
  inputs: string[]
  extra?: string | null
}): string
export function handoffStatus(
  text: string
): { status: 'done' | 'failed' | 'blocked'; reason: string | null } | null
