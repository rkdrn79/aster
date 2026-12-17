import { Suspense, lazy, useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { researchHubChatTabDomId } from './ResearchHubChatTab'
import { researchHubTerminalEntry } from './research-hub-open-chats'
import {
  findResearchTerminal,
  researchTerminalLabel,
  startResearchTerminalInBackground
} from './research-terminal-launch'
import { useResearchTerminalTools } from './use-research-terminal-tools'

// Why lazy: the live xterm loads with the first terminal, as in the dock's Terminal panel.
const ResearchTerminalView = lazy(() =>
  import('./ResearchTerminalView').then((module) => ({ default: module.ResearchTerminalView }))
)

/** The hub's main area while a terminal tab is shown. */
export const RESEARCH_HUB_TERMINAL_PANEL_ID = 'research-hub-terminal-panel'

/**
 * A terminal tab's surface in the hub's main area: the dock Terminal panel's own live view, with
 * its right-click menu, find bar and text size. A terminal with no process yet is started here.
 */
export function ResearchHubTerminalSurface({
  terminalTabId
}: {
  terminalTabId: string
}): React.JSX.Element {
  const found = useAppStore(
    useShallow((state) => {
      const terminal = findResearchTerminal(state, terminalTabId)
      return terminal
        ? {
            workspaceId: terminal.workspaceId,
            ptyId: terminal.tab.ptyId ?? null,
            label: researchTerminalLabel(terminal.tab)
          }
        : null
    })
  )
  const tools = useResearchTerminalTools({ ptyId: found?.ptyId ?? null, label: found?.label ?? '' })
  const waiting = Boolean(found && !found.ptyId)
  const workspaceId = found?.workspaceId ?? null
  useEffect(() => {
    // Why: a terminal opened with the Code layout hidden has no process until it is mounted.
    if (workspaceId && waiting) {
      startResearchTerminalInBackground(workspaceId, terminalTabId)
    }
  }, [terminalTabId, waiting, workspaceId])
  useEffect(() => {
    // Why: a new terminal takes the keyboard, as a new chat's composer does.
    tools.terminal?.focus()
  }, [tools.terminal])
  return (
    <div
      id={RESEARCH_HUB_TERMINAL_PANEL_ID}
      role="tabpanel"
      aria-labelledby={researchHubChatTabDomId(researchHubTerminalEntry(terminalTabId))}
      data-research-hub-terminal={terminalTabId}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      {found?.ptyId ? (
        <Suspense fallback={null}>
          <ResearchTerminalView ptyId={found.ptyId} tools={tools} />
        </Suspense>
      ) : (
        <p role="status" className="p-4 text-sm text-muted-foreground">
          {translate('research.panels.terminal.starting', 'Starting the terminal…')}
        </p>
      )}
    </div>
  )
}
