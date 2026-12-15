import { defineMethod } from '../core'
import { RESEARCH_WORKERS_METHODS } from '../../../../shared/research/research-inbox'
import {
  ResearchWorkersListParams,
  ResearchWorkersStartParams
} from '../../../../shared/rpc-contract/research-workers-params'
import { requireResearchPerson } from '../../../research/research-person-caller'
import {
  listResearchWorkers,
  startResearchWorker
} from '../../../research/workers/research-worker-host'

// Why workspace: the same permission as the research records a paired client already reads and
// writes. `list` is a read (Background tasks and the phone show it); `start` begins an agent's
// work on the person's behalf, so it is the person's, like every decision: refused from this
// host's own CLI, where agents run, and from a caller with no identity (research-person-caller.ts).
// The art director is not started here: the host starts it when `figures careful --review` asks.
export const RESEARCH_WORKERS_RPC_METHODS = [
  defineMethod({
    name: RESEARCH_WORKERS_METHODS.list,
    permission: 'workspace',
    params: ResearchWorkersListParams,
    handler: (params, { runtime }) => listResearchWorkers(runtime, params)
  }),
  defineMethod({
    name: RESEARCH_WORKERS_METHODS.start,
    permission: 'workspace',
    params: ResearchWorkersStartParams,
    handler: (params, { runtime, caller }) => {
      requireResearchPerson(caller)
      return startResearchWorker(runtime, params)
    }
  })
]
