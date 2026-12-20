// Branch chat from a menu that lists chats (a pane's ⋯, the Chats section): the same branch the
// chat's own menu makes, for a chat that may not be on screen.

import { toast } from 'sonner'
import type { Tab } from '../../../../shared/tab-types'
import { formatAgentTypeLabel } from '../../../../shared/agent-type-label'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/structured-agent-session-owner'
import { waitForChatTab } from './research-window-chat-launch'
import {
  branchResearchChat,
  openResearchChatHere,
  type ResearchChatBranchRequest,
  type ResearchChatBranchSource,
  type ResearchChatCopyRequest
} from './research-chat-branch-run'
import { researchChatBranchAgentBlock } from './research-chat-branch-copy'
import type { ResearchChatScope } from './research-chat-branches'
import { openResearchChatRevealing } from './research-chat-open-revealing'
import { openResearchHubChatTab, researchHubChatTabList } from './research-hub-chat-tabs'

// A paired server publishes the new chat's tab after it answers.
const BRANCH_TAB_WAIT_MS = 15_000

export function researchChatTabLabel(
  tab: Pick<Tab, 'customLabel' | 'aiVaultTitle' | 'label' | 'agentSessionAgent'>
): string {
  return (
    tab.customLabel ??
    tab.aiVaultTitle?.title ??
    (tab.label || formatAgentTypeLabel(tab.agentSessionAgent))
  )
}

/** What a branch of the chat this tab shows starts from; null for a tab that is no chat. */
export function researchChatBranchSourceForTab(tab: Tab): ResearchChatBranchSource | null {
  if (tab.contentType !== 'agent-session' || !tab.agentSessionAgent || !tab.entityId) {
    return null
  }
  const hostId = structuredAgentSessionOwnerForTab(useAppStore.getState(), tab)
  const target = structuredAgentSessionTargetForHost(hostId)
  return hostId && target
    ? {
        hostId,
        workspaceId: tab.worktreeId,
        sessionId: tab.entityId,
        agent: tab.agentSessionAgent,
        label: researchChatTabLabel(tab),
        target
      }
    : null
}

/** Opens a chat where chats open here, publishing its tab again first when it has none. */
export function openResearchChatOrReveal(scope: ResearchChatScope, sessionId: string): void {
  void openResearchChatRevealing(scope, sessionId, (shown) => openResearchChatHere(scope, shown))
}

/** A copy the person made of a hub tab is their chat too (1.4.2: the person's chats are the hub's
 *  tabs, and Chats lists them): a branch joins the strip as it opens, a fork waits there. A copy
 *  of a page's chat stays with that page, as the chat does. */
function keepCopyAsHubTab(source: ResearchChatBranchSource, sessionId: string): void {
  if (researchHubChatTabList(source)?.includes(source.sessionId)) {
    openResearchHubChatTab(source, sessionId)
  }
}

/** Makes the copy and, for a branch, opens it with `open` (by default where chats open here). A
 *  fork stays in the background with a quiet notice that opens it; a subtask shows in its chat.
 *  Failures are said in a toast; nothing is changed by one. */
export async function runResearchChatBranch(
  source: ResearchChatBranchSource,
  request: ResearchChatBranchRequest,
  open?: (sessionId: string) => void,
  copy: ResearchChatCopyRequest = { kind: 'branch' }
): Promise<string | null> {
  const outcome = await branchResearchChat(source, request, copy)
  if ('error' in outcome) {
    toast.error(outcome.error)
    return null
  }
  const openCopy = (): void => {
    if (open) {
      open(outcome.sessionId)
    } else {
      openResearchChatOrReveal(source, outcome.sessionId)
    }
  }
  if (copy.kind === 'subtask') {
    return outcome.sessionId
  }
  keepCopyAsHubTab(source, outcome.sessionId)
  await waitForChatTab(source.workspaceId, outcome.sessionId, BRANCH_TAB_WAIT_MS)
  if (copy.kind === 'fork') {
    toast(
      translate('research.chatBranches.forkedTo', 'Forked to {{name}}', { name: outcome.name }),
      { action: { label: translate('research.chatBranches.openFork', 'Open'), onClick: openCopy } }
    )
  } else {
    openCopy()
  }
  return outcome.sessionId
}

/** Branch chat or Fork to background for a tab a list shows: the whole conversation, from its
 *  latest finished message. */
export function branchResearchChatTab(
  tab: Tab,
  open?: (sessionId: string) => void,
  copy: ResearchChatCopyRequest = { kind: 'branch' }
): void {
  const source = researchChatBranchSourceForTab(tab)
  if (!source) {
    toast.error(
      translate('research.chatBranches.cannotCopyHere', "This chat can't be copied here.")
    )
    return
  }
  const blocked = researchChatBranchAgentBlock(source.agent)
  if (blocked) {
    toast.error(blocked)
    return
  }
  void runResearchChatBranch(source, { at: 'through', beforeItemId: null }, open, copy)
}
