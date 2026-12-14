import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type {
  ResearchDocument,
  ResearchRunRecord
} from '../../../../shared/research/research-records'
import type { Tab } from '../../../../shared/tab-types'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { useAppStore } from '@/store'
import { groupExperimentConversations } from './research-experiment-conversations'
import type { ResearchHomeProject } from './research-home-projects'
import {
  researchExperimentFilter,
  useResearchExperimentQueries
} from './research-sidebar-experiment-filter'
import type { ResearchTreeExperiment, ResearchTreeExperimentFilter } from './research-sidebar-tree'
import {
  researchSidebarTreeOpen,
  type ResearchSidebarTreeOverrides
} from './research-sidebar-tree-state'
import { experimentsTreeId } from './research-sidebar-tree-ids'
import { projectExperimentRecords, projectTreeExperiments } from './research-tree-experiments'
import { useResearchExperimentSidebarStatus } from './use-research-experiment-sidebar-status'

const NO_TABS: readonly Tab[] = []
const NO_RUNS: ResearchRunRecord[] = []

/**
 * What the Experiments of the open projects need beyond their records: each one's dot (read the
 * way the explorer read it, only for lists that are open), its bound chats, and the search and
 * archive filter. A folded Experiments row costs nothing.
 */
export function useResearchTreeExperiments(input: {
  projects: readonly ResearchHomeProject[]
  /** Whether a project's own node is open in the tree. */
  projectOpen: (project: ResearchHomeProject) => boolean
  overrides: ResearchSidebarTreeOverrides
  records: ResearchDocument | null
  enabled: boolean
}): {
  experiments: (project: ResearchHomeProject) => ResearchTreeExperiment[]
  filter: (project: ResearchHomeProject) => ResearchTreeExperimentFilter
} {
  const { projects, projectOpen, overrides, records, enabled } = input
  const queries = useResearchExperimentQueries((state) => state.byProject)
  const listed = projects.filter(
    (project) =>
      projectOpen(project) &&
      researchSidebarTreeOpen(overrides, experimentsTreeId(project.key), false)
  )
  const listedKey = listed.map((project) => project.key).join('\n')

  const listedRecords = useMemo(
    () => (enabled && records ? listed.flatMap((p) => projectExperimentRecords(records, p)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `listed` is keyed by `listedKey`
    [enabled, records, listedKey]
  )
  const statuses = useResearchExperimentSidebarStatus(
    listedRecords,
    records?.runs ?? NO_RUNS,
    listedRecords.length > 0
  )

  const workspaceIds = [...new Set(listedRecords.map((experiment) => experiment.workspaceId))]
  const tabsByWorkspace = useAppStore(
    useShallow((state) =>
      Object.fromEntries(
        workspaceIds.map((id) => [id, state.unifiedTabsByWorktree[id] ?? NO_TABS] as const)
      )
    )
  )
  const chats = useMemo(() => {
    const byExperiment = new Map<string, readonly Tab[]>()
    const state = useAppStore.getState()
    for (const [workspaceId, tabs] of Object.entries(tabsByWorkspace)) {
      const hostId = getResolvedExecutionHostIdForWorktree(state, workspaceId)
      for (const [experimentId, bound] of groupExperimentConversations(
        records,
        tabs,
        workspaceId,
        hostId
      )) {
        byExperiment.set(experimentId, bound)
      }
    }
    return byExperiment
  }, [records, tabsByWorkspace])

  return {
    experiments: useMemo(
      () => (project) => projectTreeExperiments(records, project, { statuses, chats }),
      [chats, records, statuses]
    ),
    filter: useMemo(
      () => (project) => researchExperimentFilter(overrides, queries, project.key),
      [overrides, queries]
    )
  }
}
