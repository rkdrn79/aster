import { defineMethod } from '../core'
import {
  ResearchPlansApproveParams,
  ResearchPlansBudgetParams,
  ResearchPlansListParams,
  ResearchPlansOverviewParams,
  ResearchProposalsDecideParams,
  ResearchProposalsListParams
} from '../../../../shared/research/research-decisions-rpc'
import {
  ResearchPlansProposeStageParams,
  ResearchProposalsHandoffParams
} from '../../../../shared/rpc-contract/research-records-params'
import {
  approveResearchProjectPlan,
  decideResearchProjectProposal,
  handoffResearchProjectProposal,
  listResearchProjectPlans,
  listResearchProjectProposals,
  proposeResearchProjectPlanStage,
  readResearchProjectPlanOverview,
  stateResearchProjectPlanBudget
} from '../../../research/research-project-decisions'
import { guardResearchProposalDecision } from '../../../research/attention/research-proposal-decision-guard'
import { resolveResearchProjectRoot } from '../../../research/research-project-files'
import { onResearchProject } from './research-project-call'

// Why workspace: a paired client already runs commands here; deciding is the person's own act,
// which the harness records as `by: 'user'`. Agents decide nothing through these: a decision from
// this host's own CLI, where they run, is refused (research-person-caller.ts).
export const RESEARCH_DECISION_METHODS = [
  defineMethod({
    name: 'researchProposals.list',
    permission: 'workspace',
    params: ResearchProposalsListParams,
    handler: async (params, { runtime }) =>
      listResearchProjectProposals(await resolveResearchProjectRoot(runtime, params.worktree), {
        experiment: params.experiment,
        state: params.state
      })
  }),
  defineMethod({
    name: 'researchProposals.decide',
    permission: 'workspace',
    params: ResearchProposalsDecideParams,
    handler: onResearchProject('person', async (root, params) => {
      await guardResearchProposalDecision(root, params)
      return { proposal: await decideResearchProjectProposal(root, params) }
    })
  }),
  defineMethod({
    name: 'researchProposals.handoff',
    permission: 'workspace',
    params: ResearchProposalsHandoffParams,
    handler: onResearchProject('person', async (root, params) => ({
      proposal: await handoffResearchProjectProposal(root, params)
    }))
  }),
  defineMethod({
    name: 'researchPlans.list',
    permission: 'workspace',
    params: ResearchPlansListParams,
    handler: async (params, { runtime }) =>
      listResearchProjectPlans(await resolveResearchProjectRoot(runtime, params.worktree))
  }),
  defineMethod({
    name: 'researchPlans.overview',
    permission: 'workspace',
    params: ResearchPlansOverviewParams,
    handler: async (params, { runtime }) =>
      readResearchProjectPlanOverview(
        await resolveResearchProjectRoot(runtime, params.worktree),
        params.plan
      )
  }),
  defineMethod({
    name: 'researchPlans.budget',
    permission: 'workspace',
    params: ResearchPlansBudgetParams,
    handler: onResearchProject('person', (root, params) =>
      stateResearchProjectPlanBudget(root, params.plan, params)
    )
  }),
  defineMethod({
    name: 'researchPlans.approve',
    permission: 'workspace',
    params: ResearchPlansApproveParams,
    handler: onResearchProject('person', (root, params) =>
      approveResearchProjectPlan(root, params.plan, params)
    )
  }),
  defineMethod({
    name: 'researchPlans.proposeStage',
    permission: 'workspace',
    params: ResearchPlansProposeStageParams,
    handler: onResearchProject('person', (root, params) =>
      proposeResearchProjectPlanStage(root, params.plan, params.stage)
    )
  })
]
