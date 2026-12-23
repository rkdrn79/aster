import { useEffect, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { Tab } from '../../../../shared/tab-types'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { isWebClientLocation } from '@/lib/web-client-location'
import {
  usePhoneResearchOverviewRefresh,
  usePhoneResearchOverviews
} from '@/phone-shell/phone-research-overviews'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import {
  findResearchActiveProject,
  useResearchHomeProjects,
  type ResearchHomeProject
} from './research-home-projects'
import { useResearchGraphWorkerScopes } from './research-graph-workers'
import { useResearchHostWorkerReads, useResearchHostWorkerScopes } from './research-host-workers'
import { researchChatSessionTabs } from './research-chat-session-tabs'
import { researchHubChatKey, useResearchHubChat } from './research-hub-chat'
import { researchHubReconciled } from './research-hub-chat-reconciled'
import { useResearchHubChatTabs } from './research-hub-chat-tabs'
import {
  researchSidebarProjectChats,
  type ResearchSidebarProjectChats
} from './research-sidebar-tree-chats'
import { selectResearchInsideProject } from './research-navigation'
import { useResearchLibrary } from './research-library-store'
import { useResearchRecords } from './research-records-store'
import { followResearchHubHostReopens } from './research-hub-host-reopened'
import { researchProjectWorkspace } from './research-sidebar-open'
import {
  buildResearchTreeRows,
  sortResearchTreeProjects,
  projectTreeId,
  type ResearchTreeConversation,
  type ResearchTreeRow
} from './research-sidebar-tree'
import { applyResearchProjectOrder } from './research-sidebar-order'
import { researchSidebarTreeOpen, useResearchSidebarTreeState } from './research-sidebar-tree-state'
import { phoneTreeExperiments } from './research-tree-experiments'
import { useResearchTreeExperiments } from './use-research-tree-experiments'
import { useResearchExperimentsShown } from './research-experiments-in-view'

const NO_TABS: readonly Tab[] = []
const NO_WORKERS: ReadonlySet<string> = new Set()
const NO_TERMINALS: AppState['tabsByWorktree'][string] = []

export type ResearchTreeData = {
  rows: ResearchTreeRow[]
  /** The projects the tree lists, in the person's order. */
  projects: ResearchHomeProject[]
  /** The open project when a project is on screen, not Home. */
  activeProject: ResearchHomeProject | null
  activeWorkspaceId: string | null
  /** The chat the open project's hub shows. */
  hubSessionId: string | undefined
}

/**
 * The tree's rows for every project. Only a project that is open in the tree has its chats and
 * Experiments read; a folded one costs one row.
 */
export function useResearchSidebarTreeRows(options: {
  withHome: boolean
  pinned: boolean
}): ResearchTreeData {
  // Chats a host lists again leave Closed for their tab, for every project, open in the tree or not.
  useEffect(() => followResearchHubHostReopens(), [])
  const recentProjects = useResearchHomeProjects()
  const order = useResearchSidebarTreeState((state) => state.order)
  // Why by name first: a project the person never placed (a new one) lands after the placed ones
  // in a steady order, rather than wherever it was last opened.
  const allProjects = useMemo(
    () => applyResearchProjectOrder(sortResearchTreeProjects(recentProjects), order.projects),
    [order.projects, recentProjects]
  )
  const insideProject = useAppStore(selectResearchInsideProject)
  const activeWorkspaceId = useAppStore((state) => state.activeWorktreeId)
  const activeHostId = useAppStore((state) => state.activeWorkspaceExecutionHostId)
  const overrides = useResearchSidebarTreeState((state) => state.overrides)
  const records = useResearchRecords((state) => state.document)
  const library = useResearchLibrary((state) => state.document)
  const savedSessions = useResearchHubChat((state) => state.sessions)
  const openHubTabs = useResearchHubChatTabs((state) => state.tabs)
  const web = isWebClientLocation()
  const showExperiments = useResearchExperimentsShown()
  const overviews = usePhoneResearchOverviews((state) => state.byWorktreeId)
  const active = useMemo(
    () =>
      insideProject
        ? findResearchActiveProject(allProjects, activeWorkspaceId, activeHostId).project
        : null,
    [activeHostId, activeWorkspaceId, allProjects, insideProject]
  )
  const projects = useMemo(
    () =>
      options.pinned ? allProjects.filter((project) => project.key === active?.key) : allProjects,
    [active?.key, allProjects, options.pinned]
  )
  usePhoneResearchOverviewRefresh(
    web && showExperiments && active ? [researchProjectWorkspace(active, activeWorkspaceId).id] : []
  )
  const projectOpen = (project: ResearchHomeProject): boolean =>
    options.pinned ||
    researchSidebarTreeOpen(overrides, projectTreeId(project.key), project.key === active?.key)
  const openWorkspaceIds = projects
    .filter(projectOpen)
    .map((project) => researchProjectWorkspace(project, activeWorkspaceId).id)
  const tabsByWorkspace = useAppStore(
    useShallow((state) =>
      Object.fromEntries(
        openWorkspaceIds.map((id) => [id, state.unifiedTabsByWorktree[id] ?? NO_TABS] as const)
      )
    )
  )

  const closedHubTabs = useResearchHubChatTabs((state) => state.closed)
  const graphWorkers = useResearchGraphWorkerScopes()
  const hostWorkers = useResearchHostWorkerScopes()
  // Why each open project: its host may have started a worker (an art director) whose tab it lists.
  const workerScopes = openWorkspaceIds.flatMap((workspaceId) => {
    const hostId = getResolvedExecutionHostIdForWorktree(useAppStore.getState(), workspaceId)
    return hostId ? [{ hostId, workspaceId }] : []
  })
  useResearchHostWorkerReads(
    workerScopes,
    Object.values(tabsByWorkspace).reduce((count, tabs) => count + tabs.length, 0)
  )
  const conversations = useMemo(() => {
    const byProject = new Map<string, ResearchSidebarProjectChats>()
    const state = useAppStore.getState()
    for (const project of projects) {
      const workspace = researchProjectWorkspace(project, activeWorkspaceId)
      const tabs = tabsByWorkspace[workspace.id]
      const hostId = getResolvedExecutionHostIdForWorktree(state, workspace.id)
      if (!tabs || !hostId) {
        continue
      }
      const scope = { hostId, workspaceId: workspace.id }
      const key = researchHubChatKey(scope)
      byProject.set(
        project.key,
        researchSidebarProjectChats({
          scope,
          chats: researchChatSessionTabs(state, tabs, hostId),
          terminals: state.tabsByWorktree[workspace.id] ?? NO_TERMINALS,
          records,
          library,
          graphWorkers: graphWorkers[key] ?? NO_WORKERS,
          hostWorkers: hostWorkers[key]?.sessions ?? NO_WORKERS,
          stored: openHubTabs,
          closed: closedHubTabs,
          saved: savedSessions,
          reconciled: researchHubReconciled(scope)
        })
      )
    }
    return byProject
  }, [
    activeWorkspaceId,
    closedHubTabs,
    graphWorkers,
    hostWorkers,
    library,
    openHubTabs,
    projects,
    records,
    savedSessions,
    tabsByWorkspace
  ])

  const { experiments: desktopExperiments, filter: experimentFilter } = useResearchTreeExperiments({
    projects,
    projectOpen,
    overrides,
    records,
    enabled: !web && showExperiments
  })
  const rows = useMemo(
    () =>
      buildResearchTreeRows({
        projects,
        activeProjectKey: active?.key ?? null,
        pinnedProjectKey: options.pinned ? (active?.key ?? '') : null,
        withHome: options.withHome,
        canCreateExperiments: !web,
        overrides,
        order,
        showExperiments,
        conversations: (project): ResearchTreeConversation[] =>
          conversations.get(project.key)?.open ?? [],
        closedChats: (project) => conversations.get(project.key)?.closed ?? [],
        experiments: (project) => {
          if (!web) {
            return desktopExperiments(project)
          }
          const workspaceId = researchProjectWorkspace(project, activeWorkspaceId).id
          return phoneTreeExperiments(overviews[workspaceId], workspaceId)
        },
        experimentFilter
      }),
    [
      active?.key,
      activeWorkspaceId,
      conversations,
      desktopExperiments,
      experimentFilter,
      options.pinned,
      options.withHome,
      order,
      overrides,
      showExperiments,
      overviews,
      projects,
      web
    ]
  )
  const hubSessionId = active ? conversations.get(active.key)?.hubSessionId : undefined
  return { rows, projects, activeProject: active, activeWorkspaceId, hubSessionId }
}
