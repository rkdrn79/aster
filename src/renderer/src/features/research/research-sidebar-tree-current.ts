import type { TopLevelView } from '../../../../shared/ui-chrome-types'
import type {
  ResearchPanel,
  ResearchPanelDockLayout,
  ResearchPanelKind
} from './research-panel-dock-layout'
import type { ResearchSpace, ResearchTreeRow } from './research-sidebar-tree'

/** The panels a space shows, and the full page it opens as; either one means "you are here". */
const SPACE_PLACES: Record<
  ResearchSpace,
  { panels: readonly ResearchPanelKind[]; page: TopLevelView }
> = {
  writing: { panels: ['manuscript'], page: 'research-writing' },
  figures: { panels: ['figures'], page: 'research-figures' },
  rebuttal: { panels: ['rebuttal'], page: 'research-rebuttal' },
  library: { panels: ['library'], page: 'research-library' },
  workbench: { panels: ['files', 'terminal'], page: 'terminal' }
}

export type ResearchTreePlace = {
  insideProject: boolean
  activeView: TopLevelView
  activeProjectKey: string | null
  /** The chat the open project's hub shows. */
  hubSessionId: string | undefined
  /** The open project's dock: what each column shows right now. */
  layout: ResearchPanelDockLayout
}

function shownPanels(place: ResearchTreePlace): ResearchPanel[] {
  return place.layout.columns.flatMap((column) => {
    const panel = place.layout.panels[column.activeId]
    return panel ? [panel] : []
  })
}

/** The open project's space, when its panel is shown in the hub or its full page is open. */
export function researchSpaceCurrent(space: ResearchSpace, place: ResearchTreePlace): boolean {
  const where = SPACE_PLACES[space]
  return (
    place.activeView === where.page ||
    (place.activeView === 'research-hub' &&
      shownPanels(place).some((panel) => where.panels.includes(panel.kind)))
  )
}

/** The open project's Experiments, when the Runs panel is shown or the Experiments page is open. */
export function researchExperimentsCurrent(place: ResearchTreePlace): boolean {
  return (
    place.activeView === 'research-experiments' ||
    (place.activeView === 'research-hub' &&
      shownPanels(place).some((panel) => panel.kind === 'runs'))
  )
}

/** Whether a row is where the person is now: the open chat, a shown panel, or a full page. */
export function researchTreeRowCurrent(row: ResearchTreeRow, place: ResearchTreePlace): boolean {
  // Why an Experiment's chat is never current: it is the current row in the Chats list already.
  switch (row.kind) {
    case 'home':
      return !place.insideProject && place.activeView === 'terminal'
    case 'planning':
      return place.activeView === 'research-deadlines'
    case 'compute':
      return place.activeView === 'research-compute'
    case 'chats':
    case 'new-chat':
    case 'new-experiment':
    case 'experiment-filter':
    case 'experiment-chat':
    case 'workbench-worktree':
    case 'workbench-task':
    case 'workbench-empty':
    case 'more':
      return false
    case 'project':
    case 'conversation':
    case 'experiments':
    case 'experiment':
    case 'space':
    case 'workbench-agent':
      break
  }
  if (!place.insideProject || row.project.key !== place.activeProjectKey) {
    return false
  }
  const onHub = place.activeView === 'research-hub'
  switch (row.kind) {
    case 'project':
      // Why only folded: open, its rows below say where the person is.
      return !row.expanded
    case 'conversation':
      return onHub && row.conversation.tab.entityId === place.hubSessionId
    case 'experiments':
      return researchExperimentsCurrent(place)
    case 'experiment':
      return (
        onHub &&
        shownPanels(place).some(
          (panel) => panel.kind === 'experiment' && panel.target === row.experiment.id
        )
      )
    case 'space':
      return researchSpaceCurrent(row.space, place)
    case 'workbench-agent':
      return (
        onHub &&
        shownPanels(place).some(
          (panel) => panel.kind === 'terminal' && panel.target === row.agent.terminalId
        )
      )
  }
}
