import type { GraphAttempt, GraphNode, GraphOwner, GraphRecord } from './research-graph-schema.mjs'
import type { GraphView } from './research-graph-state.mjs'

export function graphPaths(
  projectPath: string,
  id?: string | null
): { directory: string; file: string; lock: string; handoffs: string }
export function handoffPath(projectPath: string, id: string, nodeId: string): string
export function graphTag(id: string): string
export function readGraph(projectPath: string, id: string): Promise<GraphRecord>
export function listGraphs(
  projectPath: string
): Promise<{ graphs: GraphRecord[]; problems: string[] }>
export function updateGraph<T>(
  projectPath: string,
  id: string,
  change: (record: GraphRecord) => T | Promise<T>,
  options?: { now?: Date }
): Promise<{ record: GraphRecord; result: Awaited<T> }>
export function defineGraph(
  projectPath: string,
  raw: unknown,
  options?: { now?: Date; owner?: GraphOwner | null; replace?: boolean }
): Promise<GraphRecord>
export function openAttempt(
  record: GraphRecord,
  nodeId: string,
  fields: Partial<GraphAttempt>,
  now: Date
): GraphAttempt
export function noteAttempt(
  record: GraphRecord,
  nodeId: string,
  fields: Partial<GraphAttempt>
): GraphAttempt
export function settleAttempt(
  record: GraphRecord,
  nodeId: string,
  input: {
    outcome: 'accepted' | 'failed' | 'blocked' | 'retry' | 'cancelled'
    reason?: string | null
    by?: string
  } & Partial<GraphAttempt>,
  now: Date
): GraphAttempt
export function decideNode(
  record: GraphRecord,
  nodeId: string,
  input: { decision: 'approved' | 'rejected'; note?: string | null; by: string },
  now: Date
): GraphAttempt
export function retryNode(
  record: GraphRecord,
  nodeId: string,
  input: { by: string },
  now: Date
): GraphNode
export function cancelNode(
  record: GraphRecord,
  nodeId: string,
  input: { by: string },
  now: Date
): GraphNode
export function cancelGraph(
  record: GraphRecord,
  input: { reason?: string | null; by: string },
  now: Date
): { stopped: string[] }
export function repairNode(
  record: GraphRecord,
  rootId: string,
  rawNodes: unknown[],
  input: { by?: string },
  now: Date
): { root: string; cycle: number; added: string[] }
export function extendGraph(
  record: GraphRecord,
  rawNodes: unknown
): { round: number; added: string[] }
export function changeGraph<T>(
  projectPath: string,
  id: string,
  change: (record: GraphRecord, now: Date) => T,
  options?: { now?: Date }
): Promise<{ result: T; graph: GraphView }>
export function soleActiveGraph(projectPath: string): Promise<string>
