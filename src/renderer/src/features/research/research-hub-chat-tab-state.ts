import { translate } from '@/i18n/i18n'
import type { TerminalTabActivityStatus } from '@/components/tab-bar/terminal-tab-activity-status'
import { useTerminalTabActivity } from '@/components/tab-bar/use-terminal-tab-activity'

/** What a chat tab's dot says: only states that want a look get one. */
export type ResearchHubChatTabState = 'working' | 'needs-you' | 'failed'

/** The Workbench tab's live status, folded into the three the hub's dot shows. */
export function researchHubChatTabState(
  status: TerminalTabActivityStatus
): ResearchHubChatTabState | null {
  switch (status) {
    case 'working':
    case 'monitoring':
      return 'working'
    case 'permission':
      return 'needs-you'
    case 'failed':
    case 'interrupted':
      return 'failed'
    case 'active':
    case 'inactive':
    case 'unconfirmed':
    case 'done':
      return null
  }
}

export function researchHubChatTabStateLabel(state: ResearchHubChatTabState): string {
  switch (state) {
    case 'working':
      return translate('research.hub.tabs.state.working', 'Working')
    case 'needs-you':
      return translate('research.hub.tabs.state.needsYou', 'Needs you')
    case 'failed':
      return translate('research.hub.tabs.state.failed', 'Failed')
  }
}

export const RESEARCH_HUB_CHAT_TAB_DOT: Record<ResearchHubChatTabState, string> = {
  working: 'bg-status-success',
  'needs-you': 'bg-status-warning',
  failed: 'bg-destructive'
}

/** The chat's own state, read live from the same status rows its Workbench tab uses. */
export function useResearchHubChatTabState(tab: {
  id: string
  label: string
}): ResearchHubChatTabState | null {
  const { activityStatus } = useTerminalTabActivity({
    id: tab.id,
    title: tab.label,
    launchAgent: undefined
  })
  return researchHubChatTabState(activityStatus)
}
