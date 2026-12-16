import { defineMethod } from '../core'
import {
  ResearchRunStatusParams,
  ResearchRunWaitPollParams,
  ResearchRunWatchCancelParams,
  ResearchRunWatchListParams,
  ResearchRunWatchParams,
  ResearchRunWatchParkedParams,
  ResearchRunWatchWakeParams
} from '../../../../shared/rpc-contract/research-run-params'
import {
  cancelResearchRunWatch,
  createResearchRunWatch,
  listResearchRunWatches,
  wakeResearchWatches
} from '../../../research/research-run-agent-api'
import { readResearchRunStatus } from '../../../research/research-run-status'
import { decideParkedResearchWatches } from '../../../research/research-watch-owner-decision'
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
    // Why person-only: it reopens a chat the person closed, or moves a chat's watches to another;
    // an agent's CLI on this host is refused, as every inbox decision is.
    name: 'researchRun.watchParked',
    permission: 'workspace',
    params: ResearchRunWatchParkedParams,
    handler: async (params, { runtime, caller }) =>
      decideParkedResearchWatches(caller, runtime, params)
  }),
  defineMethod({
    name: 'researchRun.watchCancel',
    permission: 'workspace',
    params: ResearchRunWatchCancelParams,
    handler: async (params) => cancelResearchRunWatch(params)
  })
]
