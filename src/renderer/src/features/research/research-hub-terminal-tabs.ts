import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { closeTerminalTab } from '@/components/terminal/terminal-tab-actions'
import { resolveTerminalWorktreeRoute } from '@/lib/terminal-worktree-route'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { createWebRuntimeSessionTerminal } from '@/runtime/web-runtime-terminal-creation'
import { isWebRuntimeSessionActive } from '@/runtime/web-runtime-session-environment'
import { researchHubChatTabList, saveResearchHubChatTabs } from './research-hub-chat-tabs'
import { researchHubTerminalEntry } from './research-hub-open-chats'
import { useResearchHubChat } from './research-hub-chat'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'
import { showResearchHubTerminal, useResearchHubShownTerminal } from './research-hub-shown-terminal'
import { openResearchView } from './research-navigation'
import { createResearchShellTerminal } from './research-terminal-launch'

export {
  showResearchHubTerminal,
  useResearchHubShownTerminalId
} from './research-hub-shown-terminal'

// A terminal as a hub tab: the main area shows a chat or a terminal, as Orca and Paseo do. The
// terminal is the workspace's own (the sidebar's Terminal list and the dock's Terminal panel show
// the same one), and its tab closes it everywhere.

/** Puts a terminal's tab right after the shown tab, or at the end. */
export function withResearchHubTerminalTab(
  strip: readonly string[],
  terminalTabId: string,
  after: string | null
): string[] {
  const entry = researchHubTerminalEntry(terminalTabId)
  if (strip.includes(entry)) {
    return [...strip]
  }
  const at = after ? strip.indexOf(after) : -1
  return at === -1 ? [...strip, entry] : [...strip.slice(0, at + 1), entry, ...strip.slice(at + 1)]
}

const ARRIVAL_MS = 15_000

/** The first terminal of the workspace that was not there before, once its host lists it. */
function whenNewTerminal(workspaceId: string, before: ReadonlySet<string>): Promise<string | null> {
  const find = (): string | null =>
    (useAppStore.getState().tabsByWorktree[workspaceId] ?? []).find((tab) => !before.has(tab.id))
      ?.id ?? null
  const found = find()
  if (found) {
    return Promise.resolve(found)
  }
  return new Promise((resolve) => {
    const finish = (id: string | null): void => {
      clearTimeout(timer)
      unsubscribe()
      resolve(id)
    }
    const timer = setTimeout(() => finish(null), ARRIVAL_MS)
    const unsubscribe = useAppStore.subscribe(() => {
      const id = find()
      if (id) {
        finish(id)
      }
    })
  })
}

/**
 * A new shell of the project, opened as a hub tab beside the shown one and shown. On a paired
 * server the server opens it, and its tab follows once the server lists it. Null when it did not
 * open.
 */
export async function openResearchHubTerminal(
  scope: ResearchHubScope,
  after: string | null
): Promise<string | null> {
  const { workspaceId } = scope
  const state = useAppStore.getState()
  const before = new Set((state.tabsByWorktree[workspaceId] ?? []).map((tab) => tab.id))
  const environmentId = resolveTerminalWorktreeRoute(state, workspaceId)?.runtimeEnvironmentId
  let tabId: string | null
  if (isWebRuntimeSessionActive(environmentId)) {
    const created = await createWebRuntimeSessionTerminal({
      worktreeId: workspaceId,
      environmentId,
      activate: false
    })
    tabId = created.status === 'created' ? await whenNewTerminal(workspaceId, before) : null
  } else {
    tabId = createResearchShellTerminal(workspaceId)
  }
  if (!tabId) {
    toast.error(translate('research.hub.terminalFailed', 'The terminal did not open.'))
    return null
  }
  saveResearchHubChatTabs(
    scope,
    withResearchHubTerminalTab(researchHubChatTabList(scope) ?? [], tabId, after)
  )
  showResearchHubTerminal(scope, tabId)
  return tabId
}

/**
 * Closes the terminal everywhere, asking first while a process runs in it (the Workbench's own
 * guard). `onClosed` runs once it is gone; a cancel leaves everything as it was.
 */
export function closeResearchHubTerminal(
  scope: ResearchHubScope,
  terminalTabId: string,
  onClosed: () => void
): void {
  closeTerminalTab(terminalTabId, {
    onClosed: () => {
      const entry = researchHubTerminalEntry(terminalTabId)
      const strip = researchHubChatTabList(scope) ?? []
      if (strip.includes(entry)) {
        saveResearchHubChatTabs(
          scope,
          strip.filter((id) => id !== entry)
        )
      }
      onClosed()
    }
  })
}

/**
 * "New terminal" from anywhere (⌘K, an `aster://panel/terminal` link): a new terminal tab in the
 * open project's hub, beside the tab on screen, with the hub brought forward. False without a
 * project to open it in.
 */
export function openResearchHubTerminalHere(): boolean {
  const state = useAppStore.getState()
  const workspaceId = state.activeWorktreeId
  const hostId = workspaceId ? getResolvedExecutionHostIdForWorktree(state, workspaceId) : null
  if (!workspaceId || !hostId) {
    return false
  }
  const scope = { hostId, workspaceId }
  const key = researchHubChatKey(scope)
  const terminal = useResearchHubShownTerminal.getState().byScope[key]
  const after = terminal
    ? researchHubTerminalEntry(terminal)
    : (useResearchHubChat.getState().sessions[key] ?? null)
  openResearchView('research-hub')
  void openResearchHubTerminal(scope, after)
  return true
}
