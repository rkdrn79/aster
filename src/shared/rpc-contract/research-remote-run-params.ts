import {
  researchRemoteRunCancelSchema,
  researchRemoteRunLaunchSchema,
  researchRemoteRunRequestSchema
} from '../research/research-remote-run'

/**
 * `researchRemote.plan` and `researchRemote.launch`: send a Run to another server. On a desktop
 * they run there; on a server's orcad they are forwarded to the connected desktop.
 */
export const ResearchRemoteRunPlanParams = researchRemoteRunRequestSchema
export const ResearchRemoteRunLaunchParams = researchRemoteRunLaunchSchema
export const ResearchRemoteRunCancelParams = researchRemoteRunCancelSchema
