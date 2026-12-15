import type { Tab } from '../../../../shared/tab-types'
import type { TerminalAgent } from '../../../../shared/terminal-agent'
import { formatAgentTypeLabel } from '../../../../shared/agent-type-label'
import { isTuiAgent } from '../../../../shared/tui-agent-config'

/** The agent when the app can draw its mark: only the providers it knows have one. */
export function knownResearchAgent(agent: unknown): TerminalAgent | null {
  return isTuiAgent(agent) || agent === 'dsb' ? agent : null
}

/**
 * The agent behind a chat, when the app can draw its mark: a structured chat names its provider.
 * Anything else (a provider this build does not list, or a chat that does not say) stays null,
 * and its row keeps the plain chat glyph.
 */
export function researchChatAgent(
  tab: Pick<Tab, 'contentType' | 'agentSessionAgent'>
): TerminalAgent | null {
  return tab.contentType === 'agent-session' ? knownResearchAgent(tab.agentSessionAgent) : null
}

/** The agent's name as people say it ("Claude", "Codex"), or null for a chat with no known agent. */
export function researchChatAgentLabel(
  tab: Pick<Tab, 'contentType' | 'agentSessionAgent'>
): string | null {
  const agent = researchChatAgent(tab)
  return agent ? formatAgentTypeLabel(agent) : null
}
