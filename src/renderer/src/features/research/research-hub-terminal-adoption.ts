import { useEffect } from 'react'
import { create } from 'zustand'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { structuredAgentSessionOwnerForTab } from '@/runtime/structured-agent-session-owner'
import type {
  ResearchDelegationRecord,
  ResearchDocument
} from '../../../../shared/research/research-records'
import { useResearchActiveProject } from './research-home-projects'
import { researchHubChatTabList, saveResearchHubChatTabs } from './research-hub-chat-tabs'
import {
  persistSavedRecord,
  readSavedRecord,
  type SavedRecord
} from './research-hub-chat-tabs-storage'
import { researchHubTerminalEntry } from './research-hub-open-chats'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'
import {
  researchOrchestrationWorkerContexts,
  researchOrchestrationWorkerTabIds
} from './research-orchestration-worker-tabs'
import type { ResearchAgentWorkspace } from './research-project-agent-groups'
import { useResearchRecords } from './research-records-store'
import { useResearchSlackBackgroundTasks } from './research-slack-background-tasks'
import { researchWorkbenchAgentGroups } from './research-workbench-agents'
import { useFiguresHostOffline } from './use-figures-host-offline'

// 1.4.3 left the sidebar's Terminal space: terminals are hub tabs. Once per project, the live
// terminals the space listed that are not tabs yet (agent terminals: Claude, Codex and the like in
// a terminal) join the end of the strip, so none is left with nowhere to show. Plain shells were
// never listed there; they stay in the dock's Terminal panel, as they were.

export const RESEARCH_HUB_TERMINAL_ADOPTION_STORAGE_KEY =
  'aster.research-hub-terminal-tabs.adopted.v1'

function parseAdopted(value: unknown): SavedRecord<number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  const saved: SavedRecord<number> = {}
  for (const [key, at] of Object.entries(value)) {
    if (typeof at === 'number' && Number.isFinite(at)) {
      saved[key] = at
    }
  }
  return saved
}

/** When each project's terminals were adopted, in ms. */
export const useResearchHubTerminalAdoptionStore = create<{ byScope: SavedRecord<number> }>(() => ({
  byScope: readSavedRecord(RESEARCH_HUB_TERMINAL_ADOPTION_STORAGE_KEY, parseAdopted)
}))

/** The strip with these terminals added at its end, in order; those already there stay put. */
export function withAdoptedResearchTerminals(
  strip: readonly string[],
  terminalIds: readonly string[]
): string[] {
  const next = [...strip]
  for (const id of terminalIds) {
    const entry = researchHubTerminalEntry(id)
    if (!next.includes(entry)) {
      next.push(entry)
    }
  }
  return next
}

/**
 * The live terminals of a workspace that may become tabs: the agent terminals the Terminal space
 * listed, in its order, without a background task's hidden agent or a worker an orchestrating
 * agent started (unless pinned), which it left out too.
 */
export function researchAdoptableTerminalIds(
  state: AppState,
  workspace: ResearchAgentWorkspace,
  records: ResearchDocument | null,
  slackTasks: readonly ResearchDelegationRecord[]
): string[] {
  const allTabs = Object.values(state.unifiedTabsByWorktree).flat()
  const workerTabIds = researchOrchestrationWorkerTabIds(
    allTabs.filter((tab) => tab.worktreeId === workspace.id),
    allTabs,
    researchOrchestrationWorkerContexts(state),
    (tab) =>
      tab.contentType === 'agent-session'
        ? structuredAgentSessionOwnerForTab(state, tab)
        : (tab.executionHostId ?? getResolvedExecutionHostIdForWorktree(state, tab.worktreeId))
  )
  return researchWorkbenchAgentGroups({
    workspaces: [workspace],
    unifiedTabsByWorktree: state.unifiedTabsByWorktree,
    terminalTabsByWorktree: state.tabsByWorktree,
    resolveHost: (id) => getResolvedExecutionHostIdForWorktree(state, id),
    records,
    slackTasks,
    workerTabIds
  }).flatMap((group) => group.agents.map((agent) => agent.terminalId))
}

/** Adds the terminals to the project's strip and remembers it was done; once per project. */
export function adoptResearchHubTerminals(
  scope: ResearchHubScope,
  terminalIds: readonly string[],
  now = Date.now()
): void {
  const key = researchHubChatKey(scope)
  const { byScope } = useResearchHubTerminalAdoptionStore.getState()
  if (key in byScope) {
    return
  }
  const strip = researchHubChatTabList(scope) ?? []
  const next = withAdoptedResearchTerminals(strip, terminalIds)
  if (next.length !== strip.length) {
    saveResearchHubChatTabs(scope, next)
  }
  useResearchHubTerminalAdoptionStore.setState({
    byScope: persistSavedRecord(
      RESEARCH_HUB_TERMINAL_ADOPTION_STORAGE_KEY,
      parseAdopted,
      (left, right) => left === right,
      byScope,
      key,
      now
    )
  })
}

/**
 * Runs the adoption for the hub's project once its terminals are back (startup restoration done),
 * its records say which tabs are background tasks, and its server, if any, is connected.
 */
export function useResearchHubTerminalAdoptionOnce(scope: ResearchHubScope): void {
  const key = researchHubChatKey(scope)
  const adopted = useResearchHubTerminalAdoptionStore((state) => key in state.byScope)
  const restored = useAppStore((state) => state.terminalStartupRestorationReady)
  const records = useResearchRecords((state) => state.document)
  const offline = useFiguresHostOffline(scope.hostId)
  const { project } = useResearchActiveProject()
  const workspace = project?.workspaces.find((entry) => entry.id === scope.workspaceId) ?? null
  useEffect(() => {
    if (adopted || !restored || !records || offline || !workspace) {
      return
    }
    const slackTasks = useResearchSlackBackgroundTasks
      .getState()
      .entries.map((entry) => entry.delegation)
    adoptResearchHubTerminals(
      scope,
      researchAdoptableTerminalIds(useAppStore.getState(), workspace, records, slackTasks)
    )
  }, [adopted, offline, records, restored, scope, workspace])
}
