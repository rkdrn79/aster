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
import { graphNodeAsBound, requireUnchangedRecord } from '../attention/research-decision-binding'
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
import type { RpcCallerIdentity } from '../../runtime/rpc/rpc-caller-identity'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import { isResearchPerson } from '../research-person-caller'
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

/** The person's Cancel from the Graph panel, or an agent's on its own graph. */
export function cancelResearchGraph(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphCancelParams>,
  caller: RpcCallerIdentity | undefined
): Promise<ResearchGraphChangeResult> {
  // Why the caller: an agent's CLI that names no chat is still an agent, not the person.
  const by = isResearchPerson(caller) && !params.owner?.agentSessionId ? 'user' : 'agent'
  return changed(runtime, params, params.owner, (record, now) =>
    params.node
      ? cancelNode(record, params.node, { by }, now)
      : cancelGraph(record, { reason: params.reason ?? null, by }, now)
  )
}

/** An agent settles a node it ran itself; a human node is the person's, decided on its card. */
export function settleResearchGraphNode(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphSettleParams>
): Promise<ResearchGraphChangeResult> {
  return changed(runtime, params, undefined, (record, now) => {
    if (record.nodes.some((node) => node.id === params.node && node.human)) {
      throw new ResearchRemoteRefusal(
        `Node ${params.node} is the person’s decision: they approve or decline it on its card in Aster. Do not settle it; carry on with other ready work.`
      )
    }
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

/** Under the graph's lock: the node still as the person saw it, when they bound their call. */
function requireNodeAsSeen(
  record: GraphRecord,
  params: { node: string; expectedHash?: string },
  now: Date
): void {
  if (params.expectedHash === undefined) {
    return
  }
  const node = graphView(record, now).nodes.find((item) => item.id === params.node)
  requireUnchangedRecord(
    params.expectedHash,
    node ? graphNodeAsBound(node) : null,
    `Graph node ${params.node}`
  )
}

/** The person's Approve or Decline on a human node's card (the RPC checks the caller). */
export function decideResearchGraphNode(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphDecideParams>
): Promise<ResearchGraphChangeResult> {
  return changed(runtime, params, undefined, (record, now) => {
    requireNodeAsSeen(record, params, now)
    return decideNode(
      record,
      params.node,
      { decision: params.decision, note: params.note ?? null, by: 'user' },
      now
    )
  })
}

/** The person's Retry from the Graph panel: a fresh attempt, no repair cycle spent. */
export function retryResearchGraphNode(
  runtime: GraphRuntime,
  params: z.infer<typeof ResearchGraphRetryParams>
): Promise<ResearchGraphChangeResult> {
  return changed(runtime, params, undefined, (record, now) => {
    requireNodeAsSeen(record, params, now)
    return retryNode(record, params.node, { by: 'user' }, now)
  })
}
