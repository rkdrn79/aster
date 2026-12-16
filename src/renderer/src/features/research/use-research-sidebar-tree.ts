import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { Tab } from '../../../../shared/tab-types'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { isWebClientLocation } from '@/lib/web-client-location'
import {
  usePhoneResearchOverviewRefresh,
  usePhoneResearchOverviews
} from '@/phone-shell/phone-research-overviews'
import { useAppStore } from '@/store'
import { researchChatSessionTabs } from './ResearchAgentChatPane'
import {
  findResearchActiveProject,
  useResearchHomeProjects,
  type ResearchHomeProject
} from './research-home-projects'
import {
  classifyResearchHubConversations,
  researchHubPageLabel
} from './research-hub-conversations'
import { researchHubChatKey, researchHubSessionId, useResearchHubChat } from './research-hub-chat'
import { useResearchHubChatTabs } from './research-hub-chat-tabs'
import { selectResearchInsideProject } from './research-navigation'
import { useResearchLibrary } from './research-library-store'
import { useResearchRecords } from './research-records-store'
import { researchProjectWorkspace } from './research-sidebar-open'
import {
  buildResearchTreeRows,
  sortResearchTreeProjects,
  projectTreeId,
  spaceTreeId,
  type ResearchTreeConversation,
  type ResearchTreeRow
} from './research-sidebar-tree'
import { applyResearchProjectOrder } from './research-sidebar-order'
import { researchSidebarTreeOpen, useResearchSidebarTreeState } from './research-sidebar-tree-state'
import { phoneTreeExperiments } from './research-tree-experiments'
import { useResearchTreeExperiments } from './use-research-tree-experiments'
import { useResearchTreeTerminal } from './use-research-tree-terminal'
import { researchWindowSideId } from './research-window-surface'

const NO_TABS: readonly Tab[] = []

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
    web && active ? [researchProjectWorkspace(active, activeWorkspaceId).id] : []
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

  const conversations = useMemo(() => {
    const byProject = new Map<
      string,
      {
        scope: { hostId: string; workspaceId: string }
        chats: ReturnType<typeof researchChatSessionTabs>
      } & ReturnType<typeof classifyResearchHubConversations>
    >()
    const state = useAppStore.getState()
    for (const project of projects) {
      const workspace = researchProjectWorkspace(project, activeWorkspaceId)
      const tabs = tabsByWorkspace[workspace.id]
      const hostId = getResolvedExecutionHostIdForWorktree(state, workspace.id)
      if (!tabs || !hostId) {
        continue
      }
      const scope = { hostId, workspaceId: workspace.id }
      const chats = researchChatSessionTabs(state, tabs, hostId)
      byProject.set(project.key, {
        scope,
        chats,
        ...classifyResearchHubConversations(chats, scope, records, library)
      })
    }
    return byProject
  }, [activeWorkspaceId, library, projects, records, tabsByWorkspace])

  const { experiments: desktopExperiments, filter: experimentFilter } = useResearchTreeExperiments({
    projects,
    projectOpen,
    overrides,
    records,
    enabled: !web
  })
  // Why not in a side or a browser: a side has no terminals, and a browser's are the host's.
  const terminalEnabled = !web && !options.pinned && researchWindowSideId() === null
  const terminal = useResearchTreeTerminal(
    terminalEnabled
      ? projects.filter(
          (project) =>
            projectOpen(project) &&
            researchSidebarTreeOpen(overrides, spaceTreeId(project.key, 'terminal'), false)
        )
      : [],
    records
  )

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
        conversations: (project): ResearchTreeConversation[] => {
          const sets = conversations.get(project.key)
          return sets
            ? [
                ...sets.hubChats.map((tab) => ({ tab })),
                ...sets.pageChats.map(({ tab, home }) => ({
                  tab,
                  contextLabel: researchHubPageLabel(home)
                }))
              ]
            : []
        },
        experiments: (project) => {
          if (!web) {
            return desktopExperiments(project)
          }
          const workspaceId = researchProjectWorkspace(project, activeWorkspaceId).id
          return phoneTreeExperiments(overviews[workspaceId], workspaceId)
        },
        experimentFilter,
        ...(terminalEnabled ? { terminal } : {})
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
      overviews,
      projects,
      web,
      terminal,
      terminalEnabled
    ]
  )
  const activeSets = active ? conversations.get(active.key) : undefined
  const hubSessionId = activeSets
    ? researchHubSessionId(
        savedSessions[researchHubChatKey(activeSets.scope)],
        activeSets.chats,
        activeSets.hubChats,
        openHubTabs[researchHubChatKey(activeSets.scope)]
      )
    : undefined
  return { rows, projects, activeProject: active, activeWorkspaceId, hubSessionId }
}
