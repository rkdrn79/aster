import { defineMethod } from '../core'
import { RESEARCH_GPU_HELD_METHODS } from '../../../../shared/research/research-inbox'
import {
  ResearchGpuHeldJobParams,
  ResearchGpuHostPolicyParams,
  ResearchGpuStatusParams,
  ResearchGpuSubmitParams
} from '../../../../shared/rpc-contract/research-gpu-params'
import { applyResearchGpuHostPolicy } from '../../../research/research-gpu-host-policy'
import {
  readResearchGpuAgentStatus,
  submitResearchGpuAgentJob
} from '../../../research/research-gpu-agent-api'
import { routeResearchRemoteRpc } from '../../../research/remote-run/research-remote-run-route'
import { actOnHeldResearchGpuJob } from '../../../research/research-gpu-held-actions'
import { requireResearchPerson } from '../../../research/research-person-caller'

export const RESEARCH_GPU_METHODS = [
  defineMethod({
    name: 'researchGpu.status',
    permission: 'workspace',
    params: ResearchGpuStatusParams,
    handler: async (params, context) => {
      if (!params.all) {
        return readResearchGpuAgentStatus(params)
      }
      // Why the desktop: server names resolve through its SSH targets, which a server's orcad lacks.
      const all = await routeResearchRemoteRpc(context, 'researchGpu.statusAll', {})
      return { ...(await readResearchGpuAgentStatus({ server: undefined })), all }
    }
  }),
  defineMethod({
    // Why workspace: it runs sbatch as this user, which a terminal in Aster can do anyway.
    name: 'researchGpu.submit',
    permission: 'workspace',
    params: ResearchGpuSubmitParams,
    handler: async (params) => submitResearchGpuAgentJob(params)
  }),
  defineMethod({
    // Why settings-write: the desktop that owns the limits pushes them; agents read them only.
    name: 'researchGpu.applyHostPolicy',
    permission: 'settings-write',
    params: ResearchGpuHostPolicyParams,
    handler: async (params) => applyResearchGpuHostPolicy(params)
  }),
  defineMethod({
    // Why person-only: releasing starts a job on the person's GPUs and cancelling ends it. An
    // agent's own CLI on this server is refused (research-person-caller.ts); its `gpu submit`
    // already queues behind the budget, and only the person lifts that.
    name: RESEARCH_GPU_HELD_METHODS.release,
    permission: 'workspace',
    params: ResearchGpuHeldJobParams,
    handler: (params, { caller }) => {
      requireResearchPerson(caller)
      return actOnHeldResearchGpuJob('release', params)
    }
  }),
  defineMethod({
    name: RESEARCH_GPU_HELD_METHODS.cancelHeld,
    permission: 'workspace',
    params: ResearchGpuHeldJobParams,
    handler: (params, { caller }) => {
      requireResearchPerson(caller)
      return actOnHeldResearchGpuJob('cancel', params)
    }
  })
]
