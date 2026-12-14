import { realpath } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import type { z } from 'zod'
import { resolveProjectRoot } from '../../../research-harness/research-catalog.mjs'
import {
  cancelGraph,
  cancelNode,
  changeGraph,
  decideNode,
  defineGraph,
  extendGraph,
  listGraphs,
  readGraph,
  repairNode,
  retryNode,
  settleAttempt,
  openAttempt,
  soleActiveGraph
} from '../../../research-harness/research-graph-records.mjs'
import { graphReport } from '../../../research-harness/research-graph-report.mjs'
import type { GraphOwner, GraphRecord } from '../../../research-harness/research-graph-schema.mjs'
import {
  deriveStates,
  graphView,
  type GraphView
} from '../../../research-harness/research-graph-state.mjs'
import type {
  ResearchGraphCancelParams,
  ResearchGraphDecideParams,
  ResearchGraphDefineParams,
  ResearchGraphExtendParams,
  ResearchGraphListParams,
  ResearchGraphRepairParams,
  ResearchGraphReportParams,
  ResearchGraphRetryParams,
  ResearchGraphSettleParams,
  ResearchGraphTrackParams
} from '../../../shared/rpc-contract/research-graph-params'
import type { ResearchWatchOwner } from '../../../shared/research/research-run-watch'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { resolveResearchProjectRoot } from '../research-project-files'
import { ownerFromGraph } from './research-graph-scheduler'
import { researchGraphServiceRunning, trackResearchGraph } from './research-graph-service'

// What `researchGraph.*` does: the harness's graph functions on this host's project, then the
// scheduler told to run (or re-run) the graph. Every change goes through the harness's locked
// read-modify-write, the same one the scheduler uses.

type Target = { worktree?: string; project?: string; cwd?: string }
type Caller = z.infer<typeof ResearchGraphDefineParams>['owner']
type GraphRuntime = Pick<OrcaRuntimeService, 'resolveRuntimeFileTarget' | 'requireStore'>

export type ResearchGraphChangeResult = { graph: GraphView; scheduled: boolean }

/** The project a call names: the app's workspace, or the CLI's `--project`/working folder. */
export async function researchGraphProject(runtime: GraphRuntime, target: Target): Promise<string> {
  if (target.worktree) {
    const root = await resolveResearchProjectRoot(runtime, target.worktree)
    return realpath(await resolveProjectRoot(undefined, root.path))
  }
  const start = target.project ?? target.cwd
  if (!start || !isAbsolute(start)) {
    throw new Error(
      'Name the project: run this inside it, or pass --project with an absolute path.'
    )
  }
  return realpath(await resolveProjectRoot(undefined, start))
}

function graphOwner(caller: Caller): GraphOwner | null {
  if (!caller?.agentSessionId && !caller?.paneKey && !caller?.terminalHandle) {
    return null
  }
  return {
    provider: caller.provider ?? null,
    sessionId: caller.agentSessionId ?? null,
    terminalHandle: caller.terminalHandle ?? null,
    paneKey: caller.paneKey ?? null
  }
}

function watchOwner(caller: Caller, record: GraphRecord | null): ResearchWatchOwner | null {
  return ownerFromGraph(graphOwner(caller)) ?? ownerFromGraph(record?.owner ?? null)
}

async function schedule(project: string, record: GraphRecord, caller: Caller): Promise<boolean> {
  const tracked = await trackResearchGraph({
    project,
    graphId: record.id,
    owner: watchOwner(caller, record)
  })
  return tracked !== null
}

export async function defineResearchGraph(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphDefineParams>
): Promise<ResearchGraphChangeResult> {
  const project = await researchGraphProject(runtime, params)
  const record = await defineGraph(project, params.definition, {
    owner: graphOwner(params.owner),
    replace: params.replace === true
  })
  return {
    graph: graphView(record, new Date()),
    scheduled: await schedule(project, record, params.owner)
  }
}

export async function trackResearchGraphRpc(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphTrackParams>
): Promise<ResearchGraphChangeResult> {
  const project = await researchGraphProject(runtime, params)
  const record = await readGraph(project, params.id)
  return {
    graph: graphView(record, new Date()),
    scheduled: await schedule(project, record, params.owner)
  }
}

export async function listResearchGraphs(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphListParams>
): Promise<{ graphs: GraphView[]; problems: string[]; scheduler: boolean }> {
  const project = await researchGraphProject(runtime, params)
  const now = new Date()
  if (params.id) {
    return {
      graphs: [graphView(await readGraph(project, params.id), now)],
      problems: [],
      scheduler: researchGraphServiceRunning()
    }
  }
  const { graphs, problems } = await listGraphs(project)
  return {
    graphs: graphs.map((record) => graphView(record, now)),
    problems,
    scheduler: researchGraphServiceRunning()
  }
}

export async function reportResearchGraph(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphReportParams>
): Promise<{ markdown: string; graph: GraphView; criteria: string[] }> {
  const project = await researchGraphProject(runtime, params)
  const record = await readGraph(project, params.id ?? (await soleActiveGraph(project)))
  return graphReport(project, graphView(record, new Date()), { maxChars: params.maxChars ?? 9000 })
}

/** One change on the graph file, then the scheduler runs it (again). */
async function changed(
  runtime: GraphRuntime,
  target: Target & { id: string },
  caller: Caller,
  change: (record: GraphRecord, now: Date) => unknown
): Promise<ResearchGraphChangeResult> {
  const project = await researchGraphProject(runtime, target)
  const { graph } = await changeGraph(project, target.id, change)
  const record = await readGraph(project, target.id)
  return { graph, scheduled: await schedule(project, record, caller) }
}

export function repairResearchGraph(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphRepairParams>
): Promise<ResearchGraphChangeResult> {
  return changed(runtime, params, params.owner, (record, now) =>
    repairNode(record, params.node, params.nodes ?? [], { by: 'agent' }, now)
  )
}

export function extendResearchGraph(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphExtendParams>
): Promise<ResearchGraphChangeResult> {
  return changed(runtime, params, params.owner, (record) => extendGraph(record, params.nodes))
}

export function cancelResearchGraph(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphCancelParams>
): Promise<ResearchGraphChangeResult> {
  const by = params.owner?.agentSessionId ? 'agent' : 'user'
  return changed(runtime, params, params.owner, (record, now) =>
    params.node
      ? cancelNode(record, params.node, { by }, now)
      : cancelGraph(record, { reason: params.reason ?? null, by }, now)
  )
}

export function settleResearchGraphNode(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphSettleParams>
): Promise<ResearchGraphChangeResult> {
  return changed(runtime, params, undefined, (record, now) => {
    if (deriveStates(record).get(params.node) === 'ready') {
      openAttempt(record, params.node, { lane: 'manual' }, now)
    }
    return settleAttempt(
      record,
      params.node,
      { outcome: params.outcome, reason: params.reason ?? null, by: 'agent' },
      now
    )
  })
}

/** The person's Approve or Decline on a human node's card. */
export function decideResearchGraphNode(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphDecideParams>
): Promise<ResearchGraphChangeResult> {
  return changed(runtime, params, undefined, (record, now) =>
    decideNode(
      record,
      params.node,
      { decision: params.decision, note: params.note ?? null, by: 'user' },
      now
    )
  )
}

/** The person's Retry from the Graph panel: a fresh attempt, no repair cycle spent. */
export function retryResearchGraphNode(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphRetryParams>
): Promise<ResearchGraphChangeResult> {
  return changed(runtime, params, undefined, (record, now) =>
    retryNode(record, params.node, { by: 'user' }, now)
  )
}
