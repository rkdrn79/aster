import { defineMethod } from '../core'
import {
  ResearchRemoteRunCancelParams,
  ResearchRemoteRunLaunchParams,
  ResearchRemoteRunPlanParams
} from '../../../../shared/rpc-contract/research-remote-run-params'
import { routeResearchRemoteRpc } from '../../../research/remote-run/research-remote-run-route'

export const RESEARCH_REMOTE_RUN_METHODS = [
  defineMethod({
    // Why workspace: the same reach as `gpu submit`, which also runs commands on a server for the caller.
    name: 'researchRemote.plan',
    permission: 'workspace',
    params: ResearchRemoteRunPlanParams,
    handler: async (params, context) =>
      routeResearchRemoteRpc(context, 'researchRemote.plan', params)
  }),
  defineMethod({
    name: 'researchRemote.launch',
    permission: 'workspace',
    params: ResearchRemoteRunLaunchParams,
    handler: async (params, context) =>
      routeResearchRemoteRpc(context, 'researchRemote.launch', params)
  }),
  defineMethod({
    // Why workspace: it stops a Run the caller's project started, as `run cancel` does locally.
    name: 'researchRemote.cancel',
    permission: 'workspace',
    params: ResearchRemoteRunCancelParams,
    handler: async (params, context) =>
      routeResearchRemoteRpc(context, 'researchRemote.cancel', params)
  })
]
