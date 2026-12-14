import type { ResearchHomeProject } from './research-home-projects'
import {
  experimentChatTreeId,
  experimentFilterTreeId,
  experimentsTreeId,
  experimentTreeId,
  newExperimentTreeId
} from './research-sidebar-tree-ids'
import {
  LEAF,
  NO_RESEARCH_TREE_EXPERIMENT_FILTER,
  RESEARCH_TREE_SEARCH_MIN_EXPERIMENTS,
  type PendingRow,
  type ResearchTreeExperiment,
  type TreeBuilder
} from './research-sidebar-tree-types'

function experimentRows(
  builder: TreeBuilder,
  project: ResearchHomeProject,
  experiment: ResearchTreeExperiment,
  level: number,
  parentId: string
): PendingRow[] {
  const id = experimentTreeId(project.key, experiment.id)
  const chats = experiment.chats ?? []
  const expandable = chats.length > 0
  const expanded = expandable && builder.open(id, false)
  const row: PendingRow = {
    id,
    kind: 'experiment',
    project,
    experiment,
    level,
    parentId,
    expandable,
    expanded
  }
  if (!expanded) {
    return [row]
  }
  return [
    row,
    ...chats.map((tab): PendingRow => ({
      id: experimentChatTreeId(project.key, experiment.id, tab.id),
      kind: 'experiment-chat',
      project,
      experiment,
      conversation: { tab },
      level: level + 1,
      parentId: id,
      ...LEAF
    }))
  ]
}

/**
 * A project's Experiments row and what is under it: a new-Experiment row, a search field when the
 * list is long, the Experiments the filter lets through, and each one's bound chats when opened.
 */
export function pushExperimentRows(
  builder: TreeBuilder,
  project: ResearchHomeProject,
  level: number,
  parentId: string | null
): void {
  const { source, rows } = builder
  const experimentsId = experimentsTreeId(project.key)
  const all = source.experiments(project)
  const live = all.filter((experiment) => !experiment.archived)
  const filter = source.experimentFilter?.(project) ?? NO_RESEARCH_TREE_EXPERIMENT_FILTER
  // Why only the open project: a new Experiment is made in the workspace on screen.
  const canCreate = source.canCreateExperiments && project.key === source.activeProjectKey
  const expandable = all.length > 0 || canCreate
  const experimentsOpen = expandable && builder.open(experimentsId, false)
  rows.push({
    id: experimentsId,
    kind: 'experiments',
    project,
    count: live.length,
    archived: all.length - live.length,
    showingArchived: filter.showArchived,
    level,
    parentId,
    expandable,
    expanded: experimentsOpen
  })
  if (!experimentsOpen) {
    return
  }
  if (canCreate) {
    rows.push({
      id: newExperimentTreeId(project.key),
      kind: 'new-experiment',
      project,
      level: level + 1,
      parentId: experimentsId,
      ...LEAF
    })
  }
  const listed = filter.showArchived ? all : live
  const query = filter.query.trim().toLowerCase()
  const matching = query
    ? listed.filter((experiment) => experiment.name.toLowerCase().includes(query))
    : listed
  // Why a typed query keeps the field: hiding it while it filters would strand the person in it.
  if (listed.length > RESEARCH_TREE_SEARCH_MIN_EXPERIMENTS || query) {
    rows.push({
      id: experimentFilterTreeId(project.key),
      kind: 'experiment-filter',
      project,
      query: filter.query,
      shown: matching.length,
      total: listed.length,
      level: level + 1,
      parentId: experimentsId,
      ...LEAF
    })
  }
  builder.pushLimited(experimentsId, matching, project, level + 1, (experiment) =>
    experimentRows(builder, project, experiment, level + 1, experimentsId)
  )
}
