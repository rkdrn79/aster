import type {
  ResearchWindowAction,
  ResearchWindowActionResult
} from '../../../../shared/research-window-actions'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import { closeTerminalTab } from '@/components/terminal/terminal-tab-actions'
import { runResearchBackgroundAgent } from './research-background-agent-launch'
import {
  createResearchShellTerminal,
  launchResearchTerminalAgent,
  startResearchTerminalInBackground
} from './research-terminal-launch'
import { closeChatTabHere, renameChatTabHere } from './research-window-tab-actions'
import { openManuscriptInEditor } from './research-writing-open-editor'

/** Main window: does what a research window asked of the tabs, which this window owns. */
export async function runResearchWindowAction(
  action: ResearchWindowAction
): Promise<ResearchWindowActionResult> {
  switch (action.kind) {
    case 'launch-background-agent':
      return runResearchBackgroundAgent(action.launch, action.delegation)
    case 'close-chat':
      return closeChatTabHere({
        id: action.tabId,
        entityId: action.entityId,
        worktreeId: action.workspaceId
      })
        ? { ok: true }
        : { ok: false, error: 'The chat is no longer open in the main window.' }
    case 'rename-chat':
      renameChatTabHere(action.tabId, action.label)
      return { ok: true }
    case 'create-terminal': {
      const tabId = createResearchShellTerminal(action.workspaceId, action.cwd, action.tabId)
      return tabId ? { ok: true, tabId } : { ok: true }
    }
    case 'start-terminal':
      startResearchTerminalInBackground(action.workspaceId, action.tabId)
      return { ok: true }
    case 'launch-terminal-agent': {
      const started = launchResearchTerminalAgent(action.workspaceId, action.agent)
      if (!started) {
        return {
          ok: false,
          error: translate(
            'research.window.terminalAgentFailed',
            'The agent could not start in a terminal.'
          )
        }
      }
      return 'tabId' in started ? { ok: true, tabId: started.tabId } : { ok: true }
    }
    case 'close-terminal':
      // Why no second prompt: the window that asked showed the running-process one already.
      closeTerminalTab(action.tabId, { skipRunningProcessConfirm: true })
      return { ok: true }
    case 'rename-terminal':
      useAppStore.getState().setTabCustomTitle(action.tabId, action.title)
      return { ok: true }
    case 'open-in-editor': {
      const error = openManuscriptInEditor(
        { workspaceId: action.workspaceId, hostId: action.hostId },
        action.file,
        action.besidePdf ?? null
      )
      return error ? { ok: false, error } : { ok: true }
    }
  }
}
