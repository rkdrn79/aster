import { defineMethod } from '../core'
import {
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
} from '../../../../shared/rpc-contract/research-graph-params'
import { requireResearchPerson } from '../../../research/research-person-caller'
import {
  cancelResearchGraph,
  decideResearchGraphNode,
  defineResearchGraph,
  extendResearchGraph,
  listResearchGraphs,
  repairResearchGraph,
  reportResearchGraph,
  retryResearchGraphNode,
  settleResearchGraphNode,
  trackResearchGraphRpc
} from '../../../research/graph/research-graph-api'

// Why workspace: research graphs act on a project the caller already runs agents in, the same
// permission as watches and proposals. The host that owns the project schedules its graphs.
// Agents define, repair, extend and cancel their own graphs and settle the nodes they ran. A human
// node is the person's: Approve, Decline and Retry are refused from this host's own CLI
// (research-person-caller.ts), and settle refuses a human node, or an agent could pass its own gate.
export const RESEARCH_GRAPH_METHODS = [
  defineMethod({
    name: 'researchGraph.define',
    permission: 'workspace',
    params: ResearchGraphDefineParams,
    handler: (params, { runtime }) => defineResearchGraph(runtime, params)
  }),
  defineMethod({
    name: 'researchGraph.track',
    permission: 'workspace',
    params: ResearchGraphTrackParams,
    handler: (params, { runtime }) => trackResearchGraphRpc(runtime, params)
  }),
  defineMethod({
    name: 'researchGraph.list',
    permission: 'workspace',
    params: ResearchGraphListParams,
    handler: (params, { runtime }) => listResearchGraphs(runtime, params)
  }),
  defineMethod({
    name: 'researchGraph.report',
    permission: 'workspace',
    params: ResearchGraphReportParams,
    handler: (params, { runtime }) => reportResearchGraph(runtime, params)
  }),
  defineMethod({
    name: 'researchGraph.repair',
    permission: 'workspace',
    params: ResearchGraphRepairParams,
    handler: (params, { runtime }) => repairResearchGraph(runtime, params)
  }),
  defineMethod({
    name: 'researchGraph.extend',
    permission: 'workspace',
    params: ResearchGraphExtendParams,
    handler: (params, { runtime }) => extendResearchGraph(runtime, params)
  }),
  defineMethod({
    name: 'researchGraph.cancel',
    permission: 'workspace',
    params: ResearchGraphCancelParams,
    handler: (params, { runtime, caller }) => cancelResearchGraph(runtime, params, caller)
  }),
  defineMethod({
    name: 'researchGraph.settle',
    permission: 'workspace',
    params: ResearchGraphSettleParams,
    handler: (params, { runtime }) => settleResearchGraphNode(runtime, params)
  }),
  defineMethod({
    name: 'researchGraph.decide',
    permission: 'workspace',
    params: ResearchGraphDecideParams,
    handler: (params, { runtime, caller }) => {
      requireResearchPerson(caller)
      return decideResearchGraphNode(runtime, params)
    }
  }),
  defineMethod({
    name: 'researchGraph.retry',
    permission: 'workspace',
    params: ResearchGraphRetryParams,
    handler: (params, { runtime, caller }) => {
      requireResearchPerson(caller)
      return retryResearchGraphNode(runtime, params)
    }
  })
]
