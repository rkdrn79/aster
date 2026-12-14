import { defineMethod } from '../core'
import {
  ResearchRunStatusParams,
  ResearchRunWaitPollParams,
  ResearchRunWatchCancelParams,
  ResearchRunWatchListParams,
  ResearchRunWatchParams,
  ResearchRunWatchWakeParams
} from '../../../../shared/rpc-contract/research-run-params'
import {
  cancelResearchRunWatch,
  createResearchRunWatch,
  listResearchRunWatches,
  wakeResearchWatches
} from '../../../research/research-run-agent-api'
import { readResearchRunStatus } from '../../../research/research-run-status'
import { pollResearchWait } from '../../../research/research-wait-poll'

export const RESEARCH_RUN_METHODS = [
  defineMethod({
    name: 'researchRun.status',
    permission: 'workspace',
    params: ResearchRunStatusParams,
    handler: async (params) => readResearchRunStatus(params)
  }),
  defineMethod({
    // Why workspace: the same reads as `researchRun.status`, for the items `research wait` blocks on.
    name: 'researchRun.waitPoll',
    permission: 'workspace',
    params: ResearchRunWaitPollParams,
    handler: async (params) => pollResearchWait(params)
  }),
  defineMethod({
    // Why workspace: it reads Run files and types into the caller's own agent, as `terminal send` can.
    name: 'researchRun.watch',
    permission: 'workspace',
    params: ResearchRunWatchParams,
    handler: async (params) => createResearchRunWatch(params)
  }),
  defineMethod({
    name: 'researchRun.watchList',
    permission: 'workspace',
    params: ResearchRunWatchListParams,
    handler: async (params) => listResearchRunWatches(params)
  }),
  defineMethod({
    // Why workspace: like creating a watch, it makes Aster type into the caller's own agent.
    name: 'researchRun.watchWake',
    permission: 'workspace',
    params: ResearchRunWatchWakeParams,
    handler: async (params) => wakeResearchWatches(params)
  }),
  defineMethod({
    name: 'researchRun.watchCancel',
    permission: 'workspace',
    params: ResearchRunWatchCancelParams,
    handler: async (params) => cancelResearchRunWatch(params)
  })
]
