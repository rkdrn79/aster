// What Branch says when it can't run, in one plain line each. Branch makes a new chat and leaves
// this one as it is; Rewind changes this one. Each line says who said no (the agent, the server,
// Aster), so a copy the agent refused never reads as a chat that is closed.

import { translate } from '@/i18n/i18n'
import {
  agentSessionBranchReach,
  type AgentSessionBranchReason
} from '../../../../shared/agent-session-branch'
import { formatAgentTypeLabel } from '../../../../shared/agent-type-label'
import type { AgentType } from '../../../../shared/agent-status-types'

/** `providerVersion`: the agent CLI's version when it refused itself, named so the person can tell
 *  an old or changed CLI ("Codex couldn't copy this chat (version 0.179.0)"). */
export function researchChatBranchReasonCopy(
  reason: AgentSessionBranchReason,
  agent: AgentType,
  providerVersion?: string
): string {
  const name = formatAgentTypeLabel(agent)
  switch (reason) {
    case 'unsupported':
      return providerVersion
        ? translate(
            'research.chatBranches.reason.unsupportedVersion',
            "{{agent}} on this server can't copy chats (version {{version}}). Update {{agent}} there.",
            { agent: name, version: providerVersion }
          )
        : translate(
            'research.chatBranches.reason.unsupported',
            "{{agent}} chats can't branch yet.",
            {
              agent: name
            }
          )
    case 'latest-only':
      return translate(
        'research.chatBranches.reason.latestOnly',
        '{{agent}} chats can branch only from the latest message.',
        { agent: name }
      )
    case 'invalid-target':
      return translate(
        'research.chatBranches.reason.invalidTarget',
        "A branch can't start at this message. Try the agent's reply before it."
      )
    case 'not-saved':
      return translate(
        'research.chatBranches.reason.notSaved',
        "{{agent}} hasn't saved this chat yet. Try again after it replies.",
        { agent: name }
      )
    case 'busy':
      return translate(
        'research.chatBranches.reason.busy',
        'Wait for the agent to finish, then branch.'
      )
    case 'provider-refused':
      return providerVersion
        ? translate(
            'research.chatBranches.reason.refusedVersion',
            "{{agent}} couldn't copy this chat (version {{version}}). Nothing was changed.",
            { agent: name, version: providerVersion }
          )
        : translate(
            'research.chatBranches.reason.refused',
            "{{agent}} couldn't copy this chat. Nothing was changed.",
            { agent: name }
          )
  }
}

export function researchChatBranchHostUpdateText(): string {
  return translate(
    'research.chatBranches.hostUpdate',
    'Update Aster on this server to branch its chats.'
  )
}

/** The server holding the chat did not answer, so nothing was asked of it. */
export function researchChatBranchOfflineText(): string {
  return translate(
    'research.chatBranches.offline',
    "The server isn't connected. Try again once it is."
  )
}

/** The copy was made, but the chat that should take it over did not start. */
export function researchChatBranchLaunchFailedText(): string {
  return translate(
    'research.chatBranches.launchFailed',
    "The copy was made, but its new chat didn't start. This chat is unchanged."
  )
}

/** Why this chat can't branch at all, before anything is asked of its host; null when it can. */
export function researchChatBranchAgentBlock(agent: AgentType): string | null {
  return agentSessionBranchReach(agent) === null
    ? researchChatBranchReasonCopy('unsupported', agent)
    : null
}

/** Why a message other than the latest can't start a branch; null when any message can. */
export function researchChatBranchEarlierBlock(agent: AgentType): string | null {
  return agentSessionBranchReach(agent) === 'latest-only'
    ? researchChatBranchReasonCopy('latest-only', agent)
    : null
}
