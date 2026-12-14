import type { ResearchProjectReadResult } from '../../../../shared/research/research-project-api'
import type {
  ExperimentRecord,
  ResearchDocument
} from '../../../../shared/research/research-records'
import type { Tab } from '../../../../shared/tab-types'
import type { PhoneResearchOverview } from '@/phone-shell/phone-research-overviews'
import type { ResearchHomeProject } from './research-home-projects'
import type { ResearchTreeExperiment } from './research-sidebar-tree'
import type { ExperimentSidebarStatus } from './use-research-experiment-sidebar-status'

/** A project's Experiment records, archived ones too, most recently changed first. */
export function projectExperimentRecords(
  records: ResearchDocument | null,
  project: ResearchHomeProject
): ExperimentRecord[] {
  if (!records) {
    return []
  }
  return records.experiments
    .filter((experiment) =>
      project.workspaces.some(
        (workspace) =>
          workspace.id === experiment.workspaceId &&
          (!workspace.executionHostId || workspace.executionHostId === experiment.hostId)
      )
    )
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
}

/**
 * A project's Experiments with their Run counts, archived ones marked, each with the dot the
 * explorer showed (`statuses`) and the chats bound to it.
 */
export function projectTreeExperiments(
  records: ResearchDocument | null,
  project: ResearchHomeProject,
  extras: {
    statuses?: ReadonlyMap<string, ExperimentSidebarStatus>
    chats?: ReadonlyMap<string, readonly Tab[]>
  } = {}
): ResearchTreeExperiment[] {
  if (!records) {
    return []
  }
  const runs = new Map<string, { count: number; running: boolean }>()
  for (const run of records.runs) {
    const entry = runs.get(run.experimentId) ?? { count: 0, running: false }
    entry.count += 1
    entry.running ||= run.execution === 'running'
    runs.set(run.experimentId, entry)
  }
  return projectExperimentRecords(records, project).map((experiment) => {
    const chats = extras.chats?.get(experiment.id)
    return {
      id: experiment.id,
      name: experiment.name,
      runs: runs.get(experiment.id)?.count ?? 0,
      running: runs.get(experiment.id)?.running ?? false,
      workspaceId: experiment.workspaceId,
      hostId: experiment.hostId,
      archived: experiment.archived,
      manageable: true,
      ...(extras.statuses?.has(experiment.id)
        ? { status: extras.statuses.get(experiment.id) }
        : {}),
      ...(chats?.length ? { chats } : {})
    }
  })
}

/** A browser's Experiments: the workspace's catalog as its host read it, not the desktop records. */
export function phoneTreeExperiments(
  overview: PhoneResearchOverview | undefined,
  workspaceId: string
): ResearchTreeExperiment[] {
  if (overview?.status !== 'ready') {
    return []
  }
  const result: ResearchProjectReadResult = overview.result
  return result.experiments.map((experiment) => ({
    id: experiment.slug,
    name: experiment.name || experiment.slug,
    runs: experiment.runCount,
    running: experiment.runs.some((run) => run.state === 'running'),
    workspaceId,
    hostId: 'local'
  }))
}
