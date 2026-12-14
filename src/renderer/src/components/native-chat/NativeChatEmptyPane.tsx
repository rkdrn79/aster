import { useContext } from 'react'
import { structuredAgentLabel } from '@/lib/structured-agent-session-launch-label'
import type { AgentType } from '../../../../shared/agent-status-types'
import { NativeChatEmptyState } from './NativeChatEmptyState'
import { NativeChatInstallHero } from './NativeChatInstallHero'
import type { NativeChatInstallSlotState } from './NativeChatInstallSlot'
import { NativeChatEmptyStateContext } from './native-chat-empty-state-context'

/** The pane of a chat with no messages: the install message while its host has no program to run,
 *  else the hosting surface's own empty state, or the Start-a-chat copy. */
export function NativeChatEmptyPane(props: {
  slot: NativeChatInstallSlotState
  agent: AgentType
}): React.JSX.Element {
  const { slot, agent } = props
  const custom = useContext(NativeChatEmptyStateContext)
  if (slot.kind === 'install') {
    return <NativeChatInstallHero slot={slot} agentLabel={structuredAgentLabel(agent)} />
  }
  return custom ? <>{custom}</> : <NativeChatEmptyState kind="empty" agent={agent} />
}
