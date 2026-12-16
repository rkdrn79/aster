import { defineMethod } from '../core'
import {
  ResearchAnalysisReadParams,
  ResearchBriefCheckParams,
  ResearchBriefUpdateParams,
  ResearchClaimsRefreshParams,
  ResearchExperimentParams,
  ResearchFindingsAddParams,
  ResearchFindingsListParams,
  ResearchFindingsSetStatusParams,
  ResearchMemoryDecideParams,
  ResearchMemoryEditParams,
  ResearchMemoryListParams,
  ResearchMemoryRestoreParams,
  ResearchMemoryRetireParams,
  ResearchOrganizeParams,
  ResearchRatingsAddParams,
  ResearchRatingsListParams,
  ResearchRatingsRubricParams,
  ResearchRatingsSummaryParams,
  ResearchWorkspaceParams,
  ResearchWritingCheckParams,
  ResearchWritingSkeletonConfirmParams,
  ResearchWritingSkeletonSetParams
} from '../../../../shared/rpc-contract/research-records-params'
import * as experiment from '../../../research/research-host-records-experiment'
import * as memory from '../../../research/research-host-records-memory'
import * as paper from '../../../research/research-host-records-paper'
import {
  claimAsListed,
  memoryAsListed,
  requireUnchangedRecord,
  skeletonAsListed
} from '../../../research/attention/research-decision-binding'
import { onResearchProject } from './research-project-call'

// Why workspace: a paired client already runs commands in this workspace; these are its own
// project's records, the permission `researchProposals.*` and `researchGraph.*` use.
export const RESEARCH_HOST_RECORD_METHODS = [
  defineMethod({
    name: 'researchClaims.audit',
    permission: 'workspace',
    params: ResearchWorkspaceParams,
    handler: onResearchProject('anyone', paper.auditResearchHostClaims)
  }),
  defineMethod({
    name: 'researchClaims.scan',
    permission: 'workspace',
    params: ResearchWorkspaceParams,
    handler: onResearchProject('anyone', paper.scanResearchHostClaims)
  }),
  defineMethod({
    name: 'researchClaims.refresh',
    permission: 'workspace',
    params: ResearchClaimsRefreshParams,
    handler: onResearchProject('person', async (root, params) => {
      if (params.expectedHash !== undefined) {
        const claim = await claimAsListed(root, params.claim)
        requireUnchangedRecord(params.expectedHash, claim, `Claim ${params.claim}`)
      }
      return paper.refreshResearchHostClaim(root, params.claim)
    })
  }),
  defineMethod({
    name: 'researchMemory.list',
    permission: 'workspace',
    params: ResearchMemoryListParams,
    handler: onResearchProject('anyone', (root, params) =>
      memory.listResearchHostMemory(root, params.view)
    )
  }),
  defineMethod({
    name: 'researchMemory.decide',
    permission: 'workspace',
    params: ResearchMemoryDecideParams,
    handler: onResearchProject('person', async (root, params) => {
      if (params.expectedHash !== undefined) {
        const record = await memoryAsListed(root, params.id)
        requireUnchangedRecord(params.expectedHash, record, `Memory ${params.id}`)
      }
      return memory.decideResearchHostMemory(root, params)
    })
  }),
  defineMethod({
    name: 'researchMemory.edit',
    permission: 'workspace',
    params: ResearchMemoryEditParams,
    handler: onResearchProject('person', memory.editResearchHostMemory)
  }),
  defineMethod({
    name: 'researchMemory.retire',
    permission: 'workspace',
    params: ResearchMemoryRetireParams,
    handler: onResearchProject('person', (root, params) =>
      memory.retireResearchHostMemory(root, params.id)
    )
  }),
  defineMethod({
    name: 'researchMemory.restore',
    permission: 'workspace',
    params: ResearchMemoryRestoreParams,
    handler: onResearchProject('person', (root, params) =>
      memory.restoreResearchHostMemory(root, params.id)
    )
  }),
  defineMethod({
    name: 'researchWriting.check',
    permission: 'workspace',
    params: ResearchWritingCheckParams,
    handler: onResearchProject('anyone', (root, params) =>
      paper.checkResearchHostWriting(root, params.file)
    )
  }),
  defineMethod({
    name: 'researchWriting.skeletons',
    permission: 'workspace',
    params: ResearchWorkspaceParams,
    handler: onResearchProject('anyone', paper.listResearchHostSkeletons)
  }),
  defineMethod({
    name: 'researchWriting.skeletonSet',
    permission: 'workspace',
    params: ResearchWritingSkeletonSetParams,
    handler: onResearchProject('person', paper.setResearchHostSkeleton)
  }),
  defineMethod({
    name: 'researchWriting.skeletonConfirm',
    permission: 'workspace',
    params: ResearchWritingSkeletonConfirmParams,
    handler: onResearchProject('person', async (root, params) => {
      if (params.expectedHash !== undefined) {
        const skeleton = await skeletonAsListed(root, params.section)
        requireUnchangedRecord(params.expectedHash, skeleton, `The ${params.section} skeleton`)
      }
      return paper.confirmResearchHostSkeleton(root, params.section)
    })
  }),
  defineMethod({
    name: 'researchWriting.codeFolders',
    permission: 'workspace',
    params: ResearchWorkspaceParams,
    handler: onResearchProject('anyone', paper.listResearchHostCodeFolders)
  }),
  defineMethod({
    name: 'researchAnalysis.list',
    permission: 'workspace',
    params: ResearchExperimentParams,
    handler: onResearchProject('anyone', experiment.listResearchHostAnalyses)
  }),
  defineMethod({
    name: 'researchAnalysis.read',
    permission: 'workspace',
    params: ResearchAnalysisReadParams,
    handler: onResearchProject('anyone', (root, params) =>
      experiment.readResearchHostAnalysis(root, params.path)
    )
  }),
  defineMethod({
    name: 'researchFindings.list',
    permission: 'workspace',
    params: ResearchFindingsListParams,
    handler: onResearchProject('anyone', experiment.listResearchHostFindings)
  }),
  defineMethod({
    name: 'researchFindings.add',
    permission: 'workspace',
    params: ResearchFindingsAddParams,
    handler: onResearchProject('person', experiment.addResearchHostFinding)
  }),
  defineMethod({
    name: 'researchFindings.setStatus',
    permission: 'workspace',
    params: ResearchFindingsSetStatusParams,
    handler: onResearchProject('person', experiment.setResearchHostFindingStatus)
  }),
  defineMethod({
    name: 'researchBrief.show',
    permission: 'workspace',
    params: ResearchExperimentParams,
    handler: onResearchProject('anyone', experiment.showResearchHostBrief)
  }),
  defineMethod({
    name: 'researchBrief.update',
    permission: 'workspace',
    params: ResearchBriefUpdateParams,
    handler: onResearchProject('person', experiment.updateResearchHostBrief)
  }),
  defineMethod({
    name: 'researchBrief.check',
    permission: 'workspace',
    params: ResearchBriefCheckParams,
    handler: onResearchProject('anyone', experiment.checkResearchHostExperiment)
  }),
  defineMethod({
    name: 'researchRatings.list',
    permission: 'workspace',
    params: ResearchRatingsListParams,
    handler: onResearchProject('anyone', experiment.listResearchHostRatings)
  }),
  defineMethod({
    name: 'researchRatings.add',
    permission: 'workspace',
    params: ResearchRatingsAddParams,
    handler: onResearchProject('person', experiment.addResearchHostRating)
  }),
  defineMethod({
    name: 'researchRatings.summary',
    permission: 'workspace',
    params: ResearchRatingsSummaryParams,
    handler: onResearchProject('anyone', experiment.summarizeResearchHostRatings)
  }),
  defineMethod({
    name: 'researchRatings.rubric',
    permission: 'workspace',
    params: ResearchRatingsRubricParams,
    handler: onResearchProject('anyone', (root, params) =>
      experiment.readResearchHostRubric(root, params.path)
    )
  }),
  defineMethod({
    name: 'researchOrganize.summaries',
    permission: 'workspace',
    params: ResearchExperimentParams,
    handler: onResearchProject('anyone', experiment.readResearchHostRunSummaries)
  }),
  defineMethod({
    // Why anyone: organizing is deterministic and records nobody's judgment.
    name: 'researchOrganize.organize',
    permission: 'workspace',
    params: ResearchOrganizeParams,
    handler: onResearchProject('anyone', experiment.organizeResearchHostRuns)
  })
]
