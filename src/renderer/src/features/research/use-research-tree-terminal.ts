import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { structuredAgentSessionOwnerForTab } from '@/runtime/structured-agent-session-owner'
import type { ResearchDocument } from '../../../../shared/research/research-records'
import type { ResearchHomeProject } from './research-home-projects'
import { useResearchDelegationRows } from './use-research-delegation-rows'
import { useResearchHubChatTabs } from './research-hub-chat-tabs'
import { researchHubStripTerminals } from './research-hub-open-chats'
import { useResearchSlackBackgroundTasks } from './research-slack-background-tasks'
import {
  researchOrchestrationWorkerContexts,
  researchOrchestrationWorkerTabIds
} from './research-orchestration-worker-tabs'
import { researchWorkbenchAgentGroups, researchWorkbenchTasks } from './research-workbench-agents'
import type {
  ResearchTreeTerminal,
  ResearchTreeTerminalGroup,
  ResearchTreeTerminalTask
} from './research-sidebar-tree'

const NO_GROUPS: readonly ResearchTreeTerminalGroup[] = []
const NO_TASKS: readonly ResearchTreeTerminalTask[] = []

/**
 * The Workbench lists of the projects whose Workbench row is open: terminal agents by workspace,
 * and the delegated tasks still in play. Nothing is read for a folded Workbench, and the lists
 * come back as plain data, so a terminal's title ticking does not rebuild the tree unless a row
 * changed.
 */
export function useResearchTreeTerminal(
  openProjects: readonly ResearchHomeProject[],
  records: ResearchDocument | null
): (project: ResearchHomeProject) => ResearchTreeTerminal {
  const slackEntries = useResearchSlackBackgroundTasks((state) => state.entries)
  const hubStrips = useResearchHubChatTabs((state) => state.tabs)
  const hubTerminalIds = useMemo(
    () => new Set(Object.values(hubStrips).flatMap((strip) => researchHubStripTerminals(strip))),
    [hubStrips]
  )

  const groupsKey = useAppStore((state) => {
    if (openProjects.length === 0) {
      return '[]'
    }
    const slackTasks = slackEntries.map((entry) => entry.delegation)
    const allTabs = Object.values(state.unifiedTabsByWorktree).flat()
    const lineage = researchOrchestrationWorkerContexts(state)
    return JSON.stringify(
      openProjects.map((project) => {
        const ids = new Set(project.workspaces.map((workspace) => workspace.id))
        const workerTabIds = researchOrchestrationWorkerTabIds(
          allTabs.filter((tab) => ids.has(tab.worktreeId)),
          allTabs,
          lineage,
          (tab) =>
            tab.contentType === 'agent-session'
              ? structuredAgentSessionOwnerForTab(state, tab)
              : (tab.executionHostId ??
                getResolvedExecutionHostIdForWorktree(state, tab.worktreeId))
        )
        return [
          project.key,
          researchWorkbenchAgentGroups({
            workspaces: project.workspaces,
            unifiedTabsByWorktree: state.unifiedTabsByWorktree,
            terminalTabsByWorktree: state.tabsByWorktree,
            resolveHost: (id) => getResolvedExecutionHostIdForWorktree(state, id),
            records,
            slackTasks,
            workerTabIds,
            hubTerminalIds
          })
        ]
      })
    )
  })
  const groupsByProject = useMemo(
    () => new Map<string, ResearchTreeTerminalGroup[]>(JSON.parse(groupsKey)),
    [groupsKey]
  )

  const openIds = new Set(openProjects.flatMap((project) => project.workspaces.map((w) => w.id)))
  const delegations = (records?.delegations ?? []).filter((entry) =>
    openIds.has(entry.sourceWorkspaceId)
  )
  const rows = useResearchDelegationRows(delegations)
  const tasksKey = JSON.stringify(researchWorkbenchTasks(rows))
  const tasks = useMemo<ResearchTreeTerminalTask[]>(() => JSON.parse(tasksKey), [tasksKey])

  return useMemo(
    () => (project) => {
      const own = new Set(project.workspaces.map((workspace) => workspace.id))
      const listed = tasks.filter((task) => own.has(task.sourceWorkspaceId))
      return {
        groups: groupsByProject.get(project.key) ?? NO_GROUPS,
        tasks: listed.length > 0 ? listed : NO_TASKS
      }
    },
    [groupsByProject, tasks]
  )
}
