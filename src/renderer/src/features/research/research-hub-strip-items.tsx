import { createContext } from 'react'
import { MessageSquareText, SquareTerminal } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { translate } from '@/i18n/i18n'
import { AgentIcon } from '@/lib/agent-catalog'
import { useAppStore } from '@/store'
import { formatAgentTypeLabel } from '../../../../shared/agent-type-label'
import { researchChatAgent } from './research-chat-agent'
import { researchChatDisplayTitle } from './research-chat-label'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import { researchHubTerminalTabId } from './research-hub-open-chats'
import type { ResearchHubStripItem } from './ResearchHubChatTabsMore'
import { researchTerminalLabel } from './research-terminal-launch'

/** What the hub's header strip draws, from the hub page's own view of the project. */
export type ResearchHubStripProps = {
  strip: readonly string[]
  listed: ReadonlySet<string>
  reconciled: boolean
}

/**
 * The hub page hands its strip to the tabs this way, past the chat pane that portals them into
 * its header. Outside the hub there is no strip.
 */
export const ResearchHubStripContext = createContext<ResearchHubStripProps>({
  strip: [],
  listed: new Set(),
  reconciled: true
})

/** A strip entry ready to draw: a chat with its tab, or a terminal. */
export type ResearchHubStripEntry = ResearchHubStripItem &
  ({ kind: 'chat'; tab: ResearchChatSessionTab } | { kind: 'terminal'; terminalTabId: string })

function chatIcon(tab: ResearchChatSessionTab): React.ReactNode {
  const agent = researchChatAgent(tab)
  return agent ? (
    <span data-research-chat-agent={agent} className="flex items-center justify-center">
      <AgentIcon agent={agent} size={14} />
    </span>
  ) : (
    <MessageSquareText className="size-4" />
  )
}

/** The workspace's terminals by tab id, as their tabs name them. */
export function useResearchHubTerminalLabels(
  workspaceId: string
): Readonly<Record<string, string>> {
  return useAppStore(
    useShallow((state) =>
      Object.fromEntries(
        (state.tabsByWorktree[workspaceId] ?? []).map((tab) => [tab.id, researchTerminalLabel(tab)])
      )
    )
  )
}

/** The strip's entries that still have a chat or a terminal, in order. */
export function researchHubStripEntries(
  strip: readonly string[],
  byId: ReadonlyMap<string, ResearchChatSessionTab>,
  terminalLabels: Readonly<Record<string, string>>
): ResearchHubStripEntry[] {
  return strip.flatMap((entryId): ResearchHubStripEntry[] => {
    const terminalTabId = researchHubTerminalTabId(entryId)
    if (terminalTabId) {
      const title = terminalLabels[terminalTabId]
      return title === undefined
        ? []
        : [
            {
              kind: 'terminal',
              entryId,
              terminalTabId,
              statusTabId: terminalTabId,
              title,
              icon: <SquareTerminal className="size-4" />
            }
          ]
    }
    const tab = byId.get(entryId)
    return tab
      ? [
          {
            kind: 'chat',
            entryId,
            tab,
            statusTabId: tab.id,
            title: researchChatDisplayTitle(tab),
            icon: chatIcon(tab)
          }
        ]
      : []
  })
}

/** What a tab's tooltip adds to its title: the agent and, while shown, its model; "Terminal". */
export function researchHubStripEntryDetail(
  entry: ResearchHubStripEntry,
  model: string | null
): string {
  if (entry.kind === 'terminal') {
    return translate('research.hub.newMenu.terminal', 'Terminal')
  }
  const agent = formatAgentTypeLabel(entry.tab.agentSessionAgent)
  return model
    ? translate('research.hub.agentModel', '{{agent}} with {{model}}', { agent, model })
    : agent
}

/** What a tab's × says it does. */
export function researchHubCloseHint(entry: ResearchHubStripEntry, listed: boolean): string {
  if (entry.kind === 'terminal') {
    return translate('research.hub.tabs.closeTerminalHint', 'Close the terminal')
  }
  return listed
    ? translate(
        'research.hub.tabs.closeChatHint',
        'Close the chat. Open it again from Closed in the sidebar.'
      )
    : translate('research.hub.tabs.closeTabHint', 'Close the tab')
}
