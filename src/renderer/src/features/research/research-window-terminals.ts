import { toast } from 'sonner'
import { createBrowserUuid } from '@/lib/browser-uuid'
import { resolveTerminalWorktreeRoute } from '@/lib/terminal-worktree-route'
import { guardRunningTerminalClose } from '@/components/terminal/running-terminal-close-guard'
import { useAppStore } from '@/store'
import type { TuiAgent } from '../../../../shared/tui-agent'
import type {
  ResearchWindowAction,
  ResearchWindowActionResult
} from '../../../../shared/research-window-actions'

// A project window or side shows the main window's terminals through the preview stream; making,
// starting, closing or renaming one is asked of the main window, which owns the tabs and the
// processes. A tab made here would vanish with the next copy of the main window's state.

function askMainWindow(action: ResearchWindowAction): Promise<ResearchWindowActionResult> {
  return window.api.researchWindow
    .runAction(action)
    .catch((cause: unknown) => ({ ok: false as const, error: String(cause) }))
}

function reportFailure(result: ResearchWindowActionResult): void {
  if (!result.ok) {
    toast.error(result.error)
  }
}

/** Starts a terminal that has no process yet (a parked tab), in the main window. */
export function startTerminalThroughMainWindow(workspaceId: string, tabId: string): void {
  void askMainWindow({ kind: 'start-terminal', workspaceId, tabId }).then(reportFailure)
}

/**
 * A new shell in the workspace (in `cwd` when given). Returns its tab id at once: this window names
 * the tab and the main window makes it with that id, so a panel or tab can point at it before the
 * next copy of the tabs arrives. Null for a server's workspace, whose server names its terminals.
 */
export function createShellThroughMainWindow(workspaceId: string, cwd?: string): string | null {
  const route = resolveTerminalWorktreeRoute(useAppStore.getState(), workspaceId)
  const tabId = route?.runtimeEnvironmentId ? undefined : createBrowserUuid()
  void askMainWindow({
    kind: 'create-terminal',
    workspaceId,
    ...(tabId ? { tabId } : {}),
    ...(cwd ? { cwd } : {})
  }).then(reportFailure)
  return tabId ?? null
}

/** A terminal agent in a new terminal; its tab id once the main window started it, else null. */
export async function launchTerminalAgentThroughMainWindow(
  workspaceId: string,
  agent: TuiAgent
): Promise<string | null> {
  const result = await askMainWindow({ kind: 'launch-terminal-agent', workspaceId, agent })
  reportFailure(result)
  return result.ok ? (result.tabId ?? null) : null
}

/**
 * Closes a terminal everywhere. A running process is asked about here, in the window the person is
 * looking at, as the main window asks about its own; the main window then closes it without asking.
 */
export function closeTerminalThroughMainWindow(
  tabId: string,
  tabLabel: string,
  options: { onClosed?: () => void; onCancel?: () => void } = {}
): void {
  guardRunningTerminalClose({
    terminalTabId: tabId,
    tabLabel,
    onClose: () => {
      void askMainWindow({ kind: 'close-terminal', tabId }).then((result) => {
        reportFailure(result)
        if (result.ok) {
          options.onClosed?.()
        }
      })
    },
    ...(options.onCancel ? { onCancel: options.onCancel } : {})
  })
}

export function renameTerminalThroughMainWindow(tabId: string, title: string | null): void {
  void askMainWindow({ kind: 'rename-terminal', tabId, title }).then(reportFailure)
}
