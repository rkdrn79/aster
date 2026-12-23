import type { TuiAgent } from '../../../../shared/tui-agent'
import type { TerminalTab } from '../../../../shared/terminal-tab-types'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { requestBackgroundTerminalWorktreeMount } from '@/components/terminal/background-terminal-worktree-mount'
import { launchAgentInNewTab } from '@/lib/launch-agent-in-new-tab'
import { newAgentLaunchRequestId } from '@/lib/agent-launch-request-id'
import { persistAgentLaunchTabOrder } from '@/lib/launch-agent-tab-order'
import { resolveTerminalWorktreeRoute } from '@/lib/terminal-worktree-route'
import { createWebRuntimeSessionTerminal } from '@/runtime/web-runtime-terminal-creation'
import { isWebRuntimeSessionActive } from '@/runtime/web-runtime-session-environment'
import { closeTerminalTab } from '@/components/terminal/terminal-tab-actions'
import { isResearchWindowSurface } from './research-window-surface'
import {
  closeTerminalThroughMainWindow,
  createShellThroughMainWindow,
  renameTerminalThroughMainWindow,
  startTerminalThroughMainWindow
} from './research-window-terminals'

/** What a terminal row shows: the name the person gave it, else what the terminal calls itself. */
export function researchTerminalLabel(tab: TerminalTab): string {
  return (
    tab.customTitle ??
    tab.aiVaultTitle?.title ??
    tab.quickCommandLabel ??
    tab.generatedTitle ??
    tab.defaultTitle ??
    tab.title
  )
}

/** A terminal and the workspace it runs in, wherever it was started. */
export function findResearchTerminal(
  state: Pick<AppState, 'tabsByWorktree'>,
  tabId: string | null
): { tab: TerminalTab; workspaceId: string } | null {
  if (!tabId) {
    return null
  }
  for (const [workspaceId, tabs] of Object.entries(state.tabsByWorktree)) {
    const tab = tabs.find((entry) => entry.id === tabId)
    if (tab) {
      return { tab, workspaceId }
    }
  }
  return null
}

/**
 * Starts the terminal's process with the Code layout hidden. Why: a hidden workspace's panes are
 * parked after a while, and a tab created there would wait for the Code layout to show it.
 */
export function startResearchTerminalInBackground(workspaceId: string, tabId: string): void {
  // Why: a project window or side has no terminals of its own; the main window starts them.
  if (isResearchWindowSurface()) {
    startTerminalThroughMainWindow(workspaceId, tabId)
    return
  }
  requestBackgroundTerminalWorktreeMount({ worktreeId: workspaceId, tabIds: [tabId] })
}

/**
 * A new shell in the workspace (in `cwd` when given), started in the background. Returns its tab
 * id, or null when the workspace's paired server opens it and the tab arrives once it answers.
 */
export function createResearchShellTerminal(
  workspaceId: string,
  cwd?: string,
  /** The id a project window gave the tab it asked for. */
  requestedTabId?: string
): string | null {
  if (isResearchWindowSurface()) {
    return createShellThroughMainWindow(workspaceId, cwd)
  }
  const state = useAppStore.getState()
  const environmentId = resolveTerminalWorktreeRoute(state, workspaceId)?.runtimeEnvironmentId
  if (isWebRuntimeSessionActive(environmentId)) {
    // Why: that server owns the workspace's terminals; a local tab would race its snapshot.
    void createWebRuntimeSessionTerminal({
      worktreeId: workspaceId,
      environmentId,
      ...(cwd ? { cwd } : {}),
      activate: false
    })
    return null
  }
  const tab = state.createTab(workspaceId, undefined, undefined, {
    activate: false,
    recordInteraction: false,
    ...(cwd ? { startupCwd: cwd } : {}),
    ...(requestedTabId ? { id: requestedTabId } : {})
  })
  // Why: keeps the Code layout's tab bar order, with the new terminal last.
  persistAgentLaunchTabOrder(workspaceId, tab.id)
  startResearchTerminalInBackground(workspaceId, tab.id)
  return tab.id
}

/**
 * A terminal agent (Claude, Codex, …) in a new terminal of the workspace, started in the
 * background. Null when the agent could not start; `host` when the workspace's server opens the
 * terminal and its tab arrives once it answers.
 */
export function launchResearchTerminalAgent(
  workspaceId: string,
  agent: TuiAgent,
  prompt?: string
): { tabId: string } | { host: true } | null {
  const result = launchAgentInNewTab({
    agent,
    worktreeId: workspaceId,
    requestId: newAgentLaunchRequestId(),
    requestedSurface: 'terminal',
    activate: false,
    ...(prompt ? { prompt } : {})
  })
  if (!result) {
    return null
  }
  if (result.surface.kind === 'host-published') {
    return { host: true }
  }
  startResearchTerminalInBackground(workspaceId, result.surface.tabId)
  return { tabId: result.surface.tabId }
}

/** Closes a terminal everywhere, asking first while a process runs, as the Code layout does. */
export function closeResearchTerminal(
  tabId: string,
  options: { onClosed?: () => void; onCancel?: () => void } = {}
): void {
  if (isResearchWindowSurface()) {
    const found = findResearchTerminal(useAppStore.getState(), tabId)
    closeTerminalThroughMainWindow(tabId, found ? researchTerminalLabel(found.tab) : '', options)
    return
  }
  closeTerminalTab(tabId, options)
}

/** Names a terminal as the person typed it; null gives it back its own title. */
export function renameResearchTerminal(tabId: string, title: string | null): void {
  if (isResearchWindowSurface()) {
    renameTerminalThroughMainWindow(tabId, title)
    return
  }
  useAppStore.getState().setTabCustomTitle(tabId, title)
}
