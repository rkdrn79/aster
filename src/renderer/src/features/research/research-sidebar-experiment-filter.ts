import { create } from 'zustand'
import {
  archivedTreeId,
  NO_RESEARCH_TREE_EXPERIMENT_FILTER,
  type ResearchTreeExperimentFilter
} from './research-sidebar-tree'
import {
  researchSidebarTreeOpen,
  setResearchSidebarTreeOpen,
  type ResearchSidebarTreeOverrides
} from './research-sidebar-tree-state'

/** What the person typed in each project's Experiment search; kept for the session only. */
export const useResearchExperimentQueries = create<{ byProject: Readonly<Record<string, string>> }>(
  () => ({ byProject: {} })
)

export function setResearchExperimentQuery(projectKey: string, query: string): void {
  const { byProject } = useResearchExperimentQueries.getState()
  if ((byProject[projectKey] ?? '') === query) {
    return
  }
  const next = { ...byProject }
  if (query) {
    next[projectKey] = query
  } else {
    delete next[projectKey]
  }
  useResearchExperimentQueries.setState({ byProject: next })
}

/** "Show archived" is a fold-like choice, so it lives and persists with the folds. */
export function setResearchShowArchived(projectKey: string, show: boolean): void {
  setResearchSidebarTreeOpen(archivedTreeId(projectKey), show)
}

export function researchExperimentFilter(
  overrides: ResearchSidebarTreeOverrides,
  queries: Readonly<Record<string, string>>,
  projectKey: string
): ResearchTreeExperimentFilter {
  const showArchived = researchSidebarTreeOpen(overrides, archivedTreeId(projectKey), false)
  const query = queries[projectKey] ?? ''
  return !showArchived && !query ? NO_RESEARCH_TREE_EXPERIMENT_FILTER : { query, showArchived }
}
