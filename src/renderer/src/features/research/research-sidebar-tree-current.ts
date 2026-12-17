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
  terminal: { panels: ['terminal'], page: 'terminal' }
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

/**
 * Where a row stands: `current` is the one place the person is (the chat the hub shows, a full
 * page, a folded open project), `open` is a panel of it shown beside that chat. Only one row is
 * ever current; any number can be open.
 */
export type ResearchTreeRowPlace = 'current' | 'open' | null

/** A panel open in the hub's dock, shown or behind another tab of its column. */
function panelOpen(place: ResearchTreePlace, matches: (panel: ResearchPanel) => boolean): boolean {
  return place.activeView === 'research-hub' && Object.values(place.layout.panels).some(matches)
}

export function researchTreeRowPlace(
  row: ResearchTreeRow,
  place: ResearchTreePlace
): ResearchTreeRowPlace {
  // Why an Experiment's chat is never current: it is the current row in the Chats list already.
  switch (row.kind) {
    case 'home':
      return !place.insideProject && place.activeView === 'terminal' ? 'current' : null
    case 'planning':
      return place.activeView === 'research-deadlines' ? 'current' : null
    case 'compute':
      return place.activeView === 'research-compute' ? 'current' : null
    case 'chats':
    case 'chats-closed':
    case 'closed-chat':
    case 'experiment-filter':
    case 'experiment-chat':
    case 'terminal-worktree':
    case 'terminal-task':
    case 'terminal-empty':
    case 'more':
      return null
    case 'project':
    case 'conversation':
    case 'experiments':
    case 'experiment':
    case 'space':
    case 'terminal-agent':
      break
  }
  if (!place.insideProject || row.project.key !== place.activeProjectKey) {
    return null
  }
  switch (row.kind) {
    case 'project':
      // Why only folded: open, its rows below say where the person is.
      return row.expanded ? null : 'current'
    case 'conversation':
      return place.activeView === 'research-hub' &&
        row.conversation.tab.entityId === place.hubSessionId
        ? 'current'
        : null
    case 'experiments':
      if (place.activeView === 'research-experiments') {
        return 'current'
      }
      return panelOpen(place, (panel) => panel.kind === 'runs') ? 'open' : null
    case 'experiment':
      return panelOpen(
        place,
        (panel) => panel.kind === 'experiment' && panel.target === row.experiment.id
      )
        ? 'open'
        : null
    case 'space': {
      const where = SPACE_PLACES[row.space]
      if (place.activeView === where.page) {
        return 'current'
      }
      return panelOpen(place, (panel) => where.panels.includes(panel.kind)) ? 'open' : null
    }
    case 'terminal-agent':
      return panelOpen(
        place,
        (panel) => panel.kind === 'terminal' && panel.target === row.agent.terminalId
      )
        ? 'open'
        : null
  }
}
