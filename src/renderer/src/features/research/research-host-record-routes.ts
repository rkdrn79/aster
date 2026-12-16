import { z } from 'zod'
import { relativePathInsideRoot } from '../../../../shared/cross-platform-path'
import {
  researchProposalListSchema,
  type ResearchProposalList
} from '../../../../shared/research/research-proposals'
import type { ResearchRunWatchSummary } from '../../../../shared/research/research-run-agent-status'
import {
  callResearchHost,
  hostRecord,
  researchRecordsTarget,
  researchRecordsUseIpc,
  ResearchHostOfflineError,
  type ResearchRecordsHost
} from './research-host-records'

// Each IPC bridge operation the research pages and chat cards use, paired with the method a
// project's own host answers it with. Same params (the host takes the workspace by selector) and
// the same result shape, so a caller never branches on where the project lives.

const hostProposalsSchema = researchProposalListSchema.extend({
  unreadable: z.array(z.object({ experiment: z.string(), reason: z.string() })).catch([])
})

/** A host's proposals of one Experiment; an Experiment it could not read fails as the IPC does. */
function oneExperimentsProposals(answer: unknown): ResearchProposalList {
  const { proposals, unreadable } = hostProposalsSchema.parse(answer)
  if (unreadable[0]) {
    throw new Error(unreadable[0].reason)
  }
  return { proposals }
}

export const researchRecords = {
  proposals: {
    list: hostRecord(
      'researchProposals.list',
      (api) => api.researchProposals?.list,
      oneExperimentsProposals
    ),
    decide: hostRecord('researchProposals.decide', (api) => api.researchProposals?.decide),
    handoff: hostRecord('researchProposals.handoff', (api) => api.researchProposals?.handoff)
  },
  plans: {
    list: hostRecord('researchPlans.list', (api) => api.researchPlans?.list),
    overview: hostRecord('researchPlans.overview', (api) => api.researchPlans?.overview),
    budget: hostRecord('researchPlans.budget', (api) => api.researchPlans?.budget),
    approve: hostRecord('researchPlans.approve', (api) => api.researchPlans?.approve),
    proposeStage: hostRecord('researchPlans.proposeStage', (api) => api.researchPlans?.proposeStage)
  },
  claims: {
    audit: hostRecord('researchClaims.audit', (api) => api.researchHarness?.claimsAudit),
    scan: hostRecord('researchClaims.scan', (api) => api.researchHarness?.claimsScan),
    refresh: hostRecord('researchClaims.refresh', (api) => api.researchHarness?.claimsRefresh)
  },
  memory: {
    list: hostRecord('researchMemory.list', (api) => api.researchMemory?.list),
    decide: hostRecord('researchMemory.decide', (api) => api.researchMemory?.decide),
    edit: hostRecord('researchMemory.edit', (api) => api.researchMemory?.edit),
    retire: hostRecord('researchMemory.retire', (api) => api.researchMemory?.retire),
    restore: hostRecord('researchMemory.restore', (api) => api.researchMemory?.restore)
  },
  writing: {
    check: hostRecord('researchWriting.check', (api) => api.researchHarness?.writingCheck),
    skeletons: hostRecord(
      'researchWriting.skeletons',
      (api) => api.researchHarness?.writingSkeletons
    ),
    skeletonSet: hostRecord(
      'researchWriting.skeletonSet',
      (api) => api.researchHarness?.writingSkeletonSet
    ),
    skeletonConfirm: hostRecord(
      'researchWriting.skeletonConfirm',
      (api) => api.researchHarness?.writingSkeletonConfirm
    ),
    codeFolders: hostRecord(
      'researchWriting.codeFolders',
      (api) => api.researchHarness?.writingCodeFolders
    )
  },
  analysis: {
    list: hostRecord('researchAnalysis.list', (api) => api.researchAnalysis?.list),
    read: hostRecord('researchAnalysis.read', (api) => api.researchAnalysis?.read)
  },
  findings: {
    list: hostRecord('researchFindings.list', (api) => api.researchFindings?.list),
    add: hostRecord('researchFindings.add', (api) => api.researchFindings?.add),
    setStatus: hostRecord('researchFindings.setStatus', (api) => api.researchFindings?.setStatus)
  },
  brief: {
    show: hostRecord('researchBrief.show', (api) => api.researchBrief?.show),
    update: hostRecord('researchBrief.update', (api) => api.researchBrief?.update),
    check: hostRecord('researchBrief.check', (api) => api.researchBrief?.check)
  },
  ratings: {
    list: hostRecord('researchRatings.list', (api) => api.researchRatings?.list),
    add: hostRecord('researchRatings.add', (api) => api.researchRatings?.add),
    summary: hostRecord('researchRatings.summary', (api) => api.researchRatings?.summary),
    rubric: hostRecord('researchRatings.rubric', (api) => api.researchRatings?.rubric)
  },
  organize: {
    summaries: hostRecord('researchOrganize.summaries', (api) => api.researchOrganize?.summaries),
    organize: hostRecord('researchOrganize.organize', (api) => api.researchOrganize?.organize)
  }
}

/**
 * Watches on Runs inside this workspace. A server keeps its own watch list
 * (`researchRun.watchList`), which spans its workspaces, so it is narrowed here as the IPC does.
 */
export async function listResearchWorkspaceWatches(
  host: ResearchRecordsHost,
  params: { workspacePath: string; all?: boolean }
): Promise<ResearchRunWatchSummary[]> {
  const ipc = researchRecordsUseIpc(host.hostId) ? window.api.researchWatches?.list : undefined
  if (ipc) {
    return ipc(params)
  }
  if (!researchRecordsTarget(host.hostId)) {
    throw new ResearchHostOfflineError()
  }
  const { watches } = await callResearchHost<{ watches: ResearchRunWatchSummary[] }>(
    host,
    'researchRun.watchList',
    { all: params.all ?? false }
  )
  return watches.filter(
    (watch) => relativePathInsideRoot(params.workspacePath, watch.projectPath) !== null
  )
}
