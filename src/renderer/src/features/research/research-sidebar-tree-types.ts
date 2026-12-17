import type { Tab } from '../../../../shared/tab-types'
import type { ResearchHubClosedChat } from './research-hub-open-chats'
import type { ResearchHomeProject } from './research-home-projects'
import type { ResearchSidebarOrder } from './research-sidebar-order'
import type { ResearchSidebarTreeOverrides } from './research-sidebar-tree-state'

/** The research spaces under a project, in the order a person starts with. */
export const RESEARCH_SPACES = ['writing', 'figures', 'rebuttal', 'library', 'terminal'] as const
export type ResearchSpace = (typeof RESEARCH_SPACES)[number]

/** Longer lists show this many rows, then a row that shows the rest. */
export const RESEARCH_TREE_ROWS_SHOWN = 6

/** A project with more Experiments than this gets a small search field above them. */
export const RESEARCH_TREE_SEARCH_MIN_EXPERIMENTS = 8

export type ResearchTreeConversation = {
  tab: Tab
  /** The page a chat was started from, when it is not a hub chat of its own. */
  contextLabel?: string
}

/** The one dot an Experiment carries: failed beats needs-you beats running. */
export type ResearchTreeExperimentStatus = {
  state: 'failed' | 'needs-you' | 'running' | null
  needsYou: number
}

export type ResearchTreeExperiment = {
  id: string
  name: string
  runs: number
  running: boolean
  workspaceId: string
  hostId: string
  archived?: boolean
  /** Needs-you and failed signals; absent where the host's catalog is all there is (a browser). */
  status?: ResearchTreeExperimentStatus
  /** Its bound chats, docked and linked, in tab order. */
  chats?: readonly Tab[]
  /** Rename, archive and delete work on the desktop's records only. */
  manageable?: boolean
}

export type ResearchTreeExperimentFilter = { query: string; showArchived: boolean }

/** A terminal agent of a workspace, as the old Workbench list showed it. */
export type ResearchTreeTerminalAgent = {
  /** The unified tab's id. */
  id: string
  /** The terminal tab the Terminal panel is pointed at. */
  terminalId: string
  label: string
  workspaceId: string
  hostId: string | null
}

export type ResearchTreeTerminalGroup = {
  workspaceId: string
  hostId: string | null
  name: string
  branch: string | null
  agents: readonly ResearchTreeTerminalAgent[]
}

/** A delegated background task still in play. */
export type ResearchTreeTerminalTask = {
  id: string
  task: string
  phase: 'running' | 'attention' | 'failed' | 'done'
  /** The lifecycle's own words, for a tooltip. */
  detail: string
  /** The workspace the task was asked from, which says which project lists it. */
  sourceWorkspaceId: string
  workspaceId: string
  hostId: string | null
  /** The agent tab the launch opened, once its host lists it. */
  tabId: string | null
}

export type ResearchTreeTerminal = {
  groups: readonly ResearchTreeTerminalGroup[]
  tasks: readonly ResearchTreeTerminalTask[]
}

/** The Experiments filter's state for one project. */
export const NO_RESEARCH_TREE_EXPERIMENT_FILTER: ResearchTreeExperimentFilter = {
  query: '',
  showArchived: false
}

export type RowBase = {
  /** Unique and stable, so a row keeps its focus and its fold across renders. */
  id: string
  level: number
  parentId: string | null
  expandable: boolean
  expanded: boolean
}

/** Where a row sits among the rows of its parent, for assistive technology. */
export type ResearchTreePlacement = { position: number; siblings: number }

export type ResearchTreeRow = RowBase &
  ResearchTreePlacement &
  (
    | { kind: 'home' }
    | { kind: 'planning' }
    | { kind: 'compute' }
    | { kind: 'project'; project: ResearchHomeProject }
    | { kind: 'chats'; project: ResearchHomeProject; count: number }
    | { kind: 'conversation'; project: ResearchHomeProject; conversation: ResearchTreeConversation }
    | { kind: 'chats-closed'; project: ResearchHomeProject; count: number }
    | { kind: 'closed-chat'; project: ResearchHomeProject; chat: ResearchHubClosedChat }
    | {
        kind: 'experiments'
        project: ResearchHomeProject
        count: number
        archived: number
        showingArchived: boolean
        /** The open project can start one here, from the row's "+" or its menu. */
        canCreate: boolean
      }
    | {
        kind: 'experiment-filter'
        project: ResearchHomeProject
        query: string
        shown: number
        total: number
      }
    | { kind: 'experiment'; project: ResearchHomeProject; experiment: ResearchTreeExperiment }
    | {
        kind: 'experiment-chat'
        project: ResearchHomeProject
        experiment: ResearchTreeExperiment
        conversation: ResearchTreeConversation
      }
    | { kind: 'space'; project: ResearchHomeProject; space: ResearchSpace }
    | {
        kind: 'terminal-worktree'
        project: ResearchHomeProject
        group: Omit<ResearchTreeTerminalGroup, 'agents'>
        count: number
      }
    | { kind: 'terminal-agent'; project: ResearchHomeProject; agent: ResearchTreeTerminalAgent }
    | { kind: 'terminal-task'; project: ResearchHomeProject; task: ResearchTreeTerminalTask }
    | { kind: 'terminal-empty'; project: ResearchHomeProject }
    | { kind: 'more'; project: ResearchHomeProject; hidden: number; showingAll: boolean }
  )

export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
export type PendingRow = DistributiveOmit<ResearchTreeRow, keyof ResearchTreePlacement>

export type ResearchTreeSource = {
  projects: readonly ResearchHomeProject[]
  activeProjectKey: string | null
  /** A side shows its own project's children without a row for the project. */
  pinnedProjectKey: string | null
  /** The main window starts with Home, Deadlines and Compute. */
  withHome: boolean
  /** The open project can start an Experiment here; a browser or phone cannot. */
  canCreateExperiments: boolean
  overrides: ResearchSidebarTreeOverrides
  /** The order and hidden spaces the person chose; absent means the default order. */
  order?: ResearchSidebarOrder
  /** Read only for a project that is open in the tree, newest first. */
  conversations: (project: ResearchHomeProject) => readonly ResearchTreeConversation[]
  /** The chats closed in the project, newest first, under a folded Closed row. */
  closedChats?: (project: ResearchHomeProject) => readonly ResearchHubClosedChat[]
  /** Live and archived alike; the filter below decides which rows show. */
  experiments: (project: ResearchHomeProject) => readonly ResearchTreeExperiment[]
  experimentFilter?: (project: ResearchHomeProject) => ResearchTreeExperimentFilter
  /**
   * Read only for a project whose Workbench is open. Absent where there are no terminals to
   * list (a side, a browser), which leaves Workbench a plain row.
   */
  terminal?: (project: ResearchHomeProject) => ResearchTreeTerminal
}

/** A row that never has children. */
export const LEAF = { expandable: false, expanded: false } as const

/** What the builders of each group share: the rows so far, the folds, and the "show more" cut. */
export type TreeBuilder = {
  source: ResearchTreeSource
  rows: PendingRow[]
  open: (id: string, fallback: boolean) => boolean
  pushLimited: <T>(
    groupId: string,
    items: readonly T[],
    project: ResearchHomeProject,
    level: number,
    makeRow: (item: T) => PendingRow | PendingRow[]
  ) => void
}
