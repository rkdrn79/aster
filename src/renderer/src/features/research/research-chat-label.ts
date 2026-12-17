import { useAppStore } from '@/store'
import type { LaunchAgentInNewTabResult } from '@/lib/launch-agent-in-new-tab'
import type { Tab } from '../../../../shared/tab-types'
import { splitAsterContext } from '../../../../shared/aster-context-block'
import { defaultAgentChatLabel } from '../../../../shared/agent-session-chat-label'
import { translate } from '@/i18n/i18n'
import { researchChatTabName } from './research-chat-person-name'

// Why bounded: a remote host publishes the chat's tab after it answers; a host that never does
// must not leave a store subscription behind.
const TAB_WAIT_MS = 15_000
const TITLE_LIMIT = 60

function sessionTab(workspaceId: string, sessionId: string): Tab | undefined {
  return (useAppStore.getState().unifiedTabsByWorktree[workspaceId] ?? []).find(
    (tab) => tab.entityId === sessionId
  )
}

/** The chat's tab once its host lists it, or undefined after a while. */
export function whenResearchSessionTab(
  workspaceId: string,
  sessionId: string
): Promise<Tab | undefined> {
  const listed = sessionTab(workspaceId, sessionId)
  if (listed) {
    return Promise.resolve(listed)
  }
  return new Promise((resolve) => {
    const finish = (tab: Tab | undefined): void => {
      clearTimeout(timer)
      unsubscribe()
      resolve(tab)
    }
    const timer = setTimeout(() => finish(undefined), TAB_WAIT_MS)
    const unsubscribe = useAppStore.subscribe(() => {
      const tab = sessionTab(workspaceId, sessionId)
      if (tab) {
        finish(tab)
      }
    })
  })
}

function nameTab(tabId: string, label: string): void {
  useAppStore.getState().setTabCustomTitle(tabId, label, { recordInteraction: false })
}

function clip(part: string): string {
  const text = part.replace(/\s+/g, ' ').trim()
  return text.length > TITLE_LIMIT ? `${text.slice(0, TITLE_LIMIT - 1)}…` : text
}

/** A chat title from its parts, e.g. "Denoiser samples · agent"; each part is clipped alone. */
export function researchChatTitle(...parts: string[]): string {
  return parts.map(clip).filter(Boolean).join(' · ')
}

/** "<prefix> · <the prompt's context label>", else the fallback. */
export function researchChatTitleFromPrompt(
  prompt: string | undefined,
  prefix: string,
  fallback: string
): string {
  const label = prompt ? splitAsterContext(prompt)?.contexts[0]?.label : undefined
  return label ? researchChatTitle(prefix, label) : fallback
}

/**
 * Names a chat Aster started, as the user's own rename would, so its title never comes from the
 * prompt Aster wrote. A chat the user already named keeps that name.
 */
export function nameResearchChat(
  workspaceId: string,
  result: NonNullable<LaunchAgentInNewTabResult>,
  label: string
): void {
  if (result.surface.kind !== 'host-published') {
    nameTab(result.surface.tabId, label)
    return
  }
  void result.structuredSettlement?.then(async (settled) => {
    if (settled.kind !== 'structured' && settled.kind !== 'visibility-unknown') {
      return
    }
    const tab = await whenResearchSessionTab(workspaceId, settled.sessionId)
    if (tab && !tab.customLabel) {
      nameTab(tab.id, label)
    }
  })
}

/**
 * Gives a chat that was just opened again the name its person had given it, once its tab is
 * there. A tab that already has a name keeps it. `renamed` says the person named it themselves:
 * then the name goes back as their rename even when the host's own title reads the same for now,
 * as the host may change its title later.
 */
export async function restoreResearchChatName(
  workspaceId: string,
  sessionId: string,
  label: string,
  options: { renamed?: boolean } = {}
): Promise<void> {
  const tab = await whenResearchSessionTab(workspaceId, sessionId)
  // Why not when it already reads so: a name the chat got on its own should keep following it.
  if (tab && !tab.customLabel && (options.renamed || researchChatTabName(tab) !== label)) {
    nameTab(tab.id, label)
  }
}

/**
 * What a research chat is called: its name, else the conversation's own title. A chat with only
 * the placeholder its agent starts with ("Claude Chat") has no title yet, so it reads "New chat";
 * the agent is named beside it where that matters (the hub's header chip).
 */
export function researchChatDisplayTitle(
  tab: Pick<Tab, 'customLabel' | 'aiVaultTitle' | 'label' | 'agentSessionAgent'>
): string {
  const named = tab.customLabel ?? tab.aiVaultTitle?.title
  if (named) {
    return named
  }
  if (tab.agentSessionAgent && tab.label === defaultAgentChatLabel(tab.agentSessionAgent)) {
    return translate('research.hub.newChat', 'New chat')
  }
  return tab.label
}
