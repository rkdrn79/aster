import { z } from 'zod'
import { WorktreeSelector } from './files-target-params'
import { researchExperimentBriefPatchSchema } from '../research/research-experiment-brief'
import { researchExpectedHashSchema } from '../research/research-inbox'
import { MEMORY_DECISION_REASONS } from '../research/research-memory'
import {
  RESEARCH_FINDING_LAYERS,
  RESEARCH_FINDING_SEVERITIES,
  RESEARCH_FINDING_STATUSES,
  researchFindingEvidenceSchema
} from '../research/research-quality-findings'
import {
  RESEARCH_PAIRWISE_VERDICTS,
  RESEARCH_SINGLE_VERDICTS
} from '../research/research-sample-ratings'
import { WRITING_SKELETON_SECTIONS } from '../research/research-writing-results'

/**
 * The research record calls a page or an in-chat card makes, on the host that owns the workspace:
 * the same harness calls as the desktop's `research*:` IPC, one method per operation. Every
 * request names its workspace by selector, never by path, and each limit is the IPC schema's, so
 * a request the desktop refuses is refused here too.
 */
const experimentSlug = z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N}-]{0,63}$/u)
const proposalId = z.string().regex(/^proposal-[1-9]\d{0,8}$/u)
const planId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/u)
const stageId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:+-]{0,79}$/u)
const memoryId = z.string().regex(/^mem-[1-9]\d{0,8}$/u)
const runReference = z.string().trim().min(3).max(160)
const findingRun = z.string().trim().min(1).max(160)
const projectFile = z.string().min(1).max(4096)

export const ResearchWorkspaceParams = WorktreeSelector.extend({})
export const ResearchExperimentParams = WorktreeSelector.extend({ experiment: experimentSlug })

export const ResearchProposalsHandoffParams = ResearchExperimentParams.extend({
  id: proposalId,
  sessionId: z.string().trim().min(1).max(200).nullable()
})

export const ResearchPlansProposeStageParams = WorktreeSelector.extend({
  plan: planId,
  stage: stageId
})

export const ResearchClaimsRefreshParams = WorktreeSelector.extend({
  claim: z.string().trim().min(1).max(200),
  expectedHash: researchExpectedHashSchema
})

export const ResearchMemoryListParams = WorktreeSelector.extend({
  view: z.enum(['current', 'pending', 'approved', 'history', 'all']).optional()
})

export const ResearchMemoryDecideParams = WorktreeSelector.extend({
  id: memoryId,
  decision: z.enum(['approved', 'rejected', 'deferred']),
  reason: z.enum(MEMORY_DECISION_REASONS).nullable(),
  note: z.string().trim().max(400).nullable(),
  /** The candidate's hash as the person saw it (research-inbox.ts); a changed one is refused. */
  expectedHash: researchExpectedHashSchema
})

export const ResearchMemoryEditParams = WorktreeSelector.extend({
  id: memoryId,
  summary: z.string().trim().min(1).max(280).optional(),
  pinned: z.boolean().optional(),
  keep: z.boolean().optional()
})

export const ResearchMemoryRetireParams = WorktreeSelector.extend({ id: memoryId })
export const ResearchMemoryRestoreParams = WorktreeSelector.extend({ id: memoryId })

export const ResearchWritingCheckParams = WorktreeSelector.extend({
  file: z.string().trim().min(1).max(4096).optional()
})

const ResearchWritingSkeletonParams = WorktreeSelector.extend({
  section: z.enum(WRITING_SKELETON_SECTIONS)
})

export const ResearchWritingSkeletonConfirmParams = ResearchWritingSkeletonParams.extend({
  /** The skeleton's hash as the person read it (research-inbox.ts); a changed one is refused. */
  expectedHash: researchExpectedHashSchema
})

export const ResearchWritingSkeletonSetParams = ResearchWritingSkeletonParams.extend({
  lines: z.record(z.string().regex(/^[A-Z][A-Z-]{0,23}$/u), z.string().max(4000)),
  notes: z.string().max(20_000).optional()
})

export const ResearchAnalysisReadParams = WorktreeSelector.extend({ path: projectFile })

export const ResearchFindingsListParams = ResearchExperimentParams.extend({
  status: z.enum([...RESEARCH_FINDING_STATUSES, 'all']).optional(),
  run: findingRun.optional()
})

export const ResearchFindingsAddParams = ResearchExperimentParams.extend({
  check: z.string().regex(/^[a-z][a-z0-9.-]{0,63}$/u),
  severity: z.enum(RESEARCH_FINDING_SEVERITIES),
  layer: z.enum(RESEARCH_FINDING_LAYERS),
  text: z.string().trim().min(1).max(2000),
  runs: z.array(findingRun).max(6),
  samples: z.array(z.string().min(1).max(256)).max(50).optional(),
  evidence: z.array(researchFindingEvidenceSchema).max(12).optional()
})

export const ResearchFindingsSetStatusParams = ResearchExperimentParams.extend({
  id: z.string().trim().min(1).max(320),
  status: z.enum(RESEARCH_FINDING_STATUSES),
  note: z.string().trim().max(2000).nullable()
})

export const ResearchBriefUpdateParams = ResearchExperimentParams.extend({
  patch: researchExperimentBriefPatchSchema
})

export const ResearchBriefCheckParams = ResearchExperimentParams.extend({
  run: z.string().trim().min(1).max(160).optional()
})

export const ResearchRatingsListParams = ResearchExperimentParams.extend({
  run: runReference.optional(),
  against: runReference.optional(),
  by: z.enum(['user', 'agent']).optional()
})

export const ResearchRatingsAddParams = ResearchExperimentParams.extend({
  sampleId: z.string().min(1).max(256),
  run: runReference,
  against: runReference.nullable(),
  verdict: z.enum([...RESEARCH_SINGLE_VERDICTS, ...RESEARCH_PAIRWISE_VERDICTS]),
  tags: z.array(z.string().max(40)).max(8),
  note: z.string().max(2000).nullable(),
  blind: z.boolean()
})

export const ResearchRatingsSummaryParams = ResearchExperimentParams.extend({
  run: runReference,
  against: runReference.nullable()
})

export const ResearchRatingsRubricParams = WorktreeSelector.extend({ path: projectFile })

/** One Run or one Experiment; the handler refuses both or neither, as the IPC does. */
export const ResearchOrganizeParams = WorktreeSelector.extend({
  run: runReference.optional(),
  experiment: experimentSlug.optional()
})
