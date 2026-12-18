import { useEffect, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { Tab, TabGroup } from '../../../../shared/tab-types'
import type {
  ResearchDelegationRecord,
  ResearchDocument
} from '../../../../shared/research/research-records'
import type { ResearchLibraryDocument } from '../../../../shared/research/research-library'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { structuredAgentSessionOwnerForTab } from '@/runtime/structured-agent-session-owner'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { useResearchRecords } from './research-records-store'
import { useResearchLibrary } from './research-library-store'
import { researchConversationHome } from './research-conversation-home'
import { researchBackgroundTabIsHidden } from './research-background-tab'
import { researchChatIsSubtask } from './research-chat-branches'
import { useResearchSlackBackgroundTasks } from './research-slack-background-tasks'
import {
  researchHostWorkerScopesNow,
  researchHostWorkerTabIds,
  useResearchHostWorkerScopes,
  type ResearchHostWorkerScopes
} from './research-host-workers'
import {
  researchWritingEditorTabIds,
  useResearchWritingEditors
} from './research-writing-editor-ownership'
import {
  collapsedOrchestrationWorkerTabIds,
  researchOrchestrationWorkerContexts,
  researchOrchestrationWorkerTabIds
} from './research-orchestration-worker-tabs'

const NO_TABS: readonly Tab[] = []
const NO_GROUPS: readonly TabGroup[] = []

/** Dedicated chats and background work stay out of the Workbench unless explicitly promoted. */
export function researchHiddenTabIds(
  tabs: readonly Tab[],
  records: ResearchDocument | null,
  library: ResearchLibraryDocument | null,
  ownerOf: (tab: Tab) => string | null,
  additionalTasks: readonly ResearchDelegationRecord[] = [],
  workerTabIds: ReadonlySet<string> = new Set()
): string[] {
  return tabs.flatMap((tab) => {
    if (tab.contentType !== 'agent-session' && tab.contentType !== 'terminal') {
      return []
    }
    const owner = ownerOf(tab)
    if (researchBackgroundTabIsHidden(records, tab, owner, additionalTasks)) {
      return [tab.id]
    }
    if (workerTabIds.has(tab.id)) {
      return [tab.id]
    }
    // A subtask reports back to its chat; it opens from there, never from the Workbench.
    if (
      owner &&
      tab.contentType === 'agent-session' &&
      researchChatIsSubtask(records, { hostId: owner, workspaceId: tab.worktreeId }, tab.entityId)
    ) {
      return [tab.id]
    }
    return tab.contentType === 'agent-session' &&
      researchConversationHome(records, library, owner, tab.worktreeId, tab.entityId).kind !==
        'workbench'
      ? [tab.id]
      : []
  })
}

function hiddenTabIdsForState(
  state: AppState,
  worktreeId: string,
  records: ResearchDocument | null,
  library: ResearchLibraryDocument | null,
  writingEditors: readonly string[],
  slackTasks: readonly ResearchDelegationRecord[],
  hostWorkers: ResearchHostWorkerScopes
): string[] {
  const research = state.settings?.researchUiEnabled === true
  const lineage = researchOrchestrationWorkerContexts(state)
  // Why: the Code layout has no Library or Writing pane, so only subagents can leave its strip.
  if (!research && Object.keys(lineage).length === 0) {
    return []
  }
  const tabs = state.unifiedTabsByWorktree[worktreeId] ?? NO_TABS
  const ownerOf = (tab: Tab): string | null =>
    tab.contentType === 'agent-session'
      ? structuredAgentSessionOwnerForTab(state, tab)
      : (tab.executionHostId ?? getResolvedExecutionHostIdForWorktree(state, tab.worktreeId))
  const workers = researchOrchestrationWorkerTabIds(
    tabs,
    Object.values(state.unifiedTabsByWorktree).flat(),
    lineage,
    ownerOf
  )
  const workerTabIds =
    workers.size === 0
      ? workers
      : collapsedOrchestrationWorkerTabIds(
          workers,
          tabs,
          state.groupsByWorktree[worktreeId] ?? NO_GROUPS
        )
  if (!research) {
    return [...workerTabIds]
  }
  // Workers a host started on its own (an art director) show under the chat that asked for them.
  const hostWorkerTabIds = researchHostWorkerTabIds(tabs, hostWorkers, ownerOf)
  const workerIds = hostWorkerTabIds.length
    ? new Set([...workerTabIds, ...hostWorkerTabIds])
    : workerTabIds
  return [
    ...researchHiddenTabIds(tabs, records, library, ownerOf, slackTasks, workerIds),
    ...researchWritingEditorTabIds(tabs, writingEditors)
  ]
}

export function selectResearchHiddenTabIds(
  state: AppState,
  worktreeId: string
): ReadonlySet<string> {
  return new Set(
    hiddenTabIdsForState(
      state,
      worktreeId,
      useResearchRecords.getState().document,
      useResearchLibrary.getState().document,
      useResearchWritingEditors.getState().keys,
      useResearchSlackBackgroundTasks.getState().entries.map((entry) => entry.delegation),
      researchHostWorkerScopesNow()
    )
  )
}

export function useResearchHiddenTabIds(worktreeId: string): ReadonlySet<string> {
  const records = useResearchRecords((state) => state.document)
  const library = useResearchLibrary((state) => state.document)
  const writingEditors = useResearchWritingEditors((state) => state.keys)
  const slackEntries = useResearchSlackBackgroundTasks((state) => state.entries)
  const slackTasks = slackEntries.map((entry) => entry.delegation)
  const hostWorkers = useResearchHostWorkerScopes()
  const enabled = useAppStore((state) => state.settings?.researchUiEnabled === true)
  const ids = useAppStore(
    useShallow((state) =>
      hiddenTabIdsForState(
        state,
        worktreeId,
        records,
        library,
        writingEditors,
        slackTasks,
        hostWorkers
      )
    )
  )
  useEffect(() => {
    if (enabled) {
      void useResearchRecords.getState().load()
      void useResearchLibrary.getState().load()
    }
  }, [enabled])
  return useMemo(() => new Set(ids), [ids])
}

/** The group's most recent tab the Workbench still shows, once its active tab is hidden. */
export function researchWorkbenchFallbackTabId(
  group: Pick<TabGroup, 'activeTabId' | 'recentTabIds' | 'tabOrder'>,
  hidden: ReadonlySet<string>
): string | null {
  if (!group.activeTabId || !hidden.has(group.activeTabId)) {
    return null
  }
  const shown = (id: string): boolean => !hidden.has(id) && group.tabOrder.includes(id)
  return group.recentTabIds?.findLast(shown) ?? group.tabOrder.find(shown) ?? null
}

/** Moves a visible Workbench group off a hidden chat; the chat keeps running for its own page. */
export function useResearchWorkbenchTabFallback(
  worktreeId: string,
  groupId: string,
  isVisible: boolean,
  hidden: ReadonlySet<string>
): void {
  const fallbackTabId = useAppStore((state) => {
    const group =
      isVisible && hidden.size > 0
        ? state.groupsByWorktree[worktreeId]?.find((entry) => entry.id === groupId)
        : undefined
    return group ? researchWorkbenchFallbackTabId(group, hidden) : null
  })
  useEffect(() => {
    if (!fallbackTabId) {
      return
    }
    const state = useAppStore.getState()
    const focusedGroupId = state.activeGroupIdByWorktree[worktreeId] ?? groupId
    state.activateTab(fallbackTabId, { worktreeId, recordFocus: false })
    // Why: activateTab focuses the tab's group; keep the user's pane and resync its active surface.
    state.focusGroup(worktreeId, focusedGroupId)
  }, [fallbackTabId, groupId, worktreeId])
}
