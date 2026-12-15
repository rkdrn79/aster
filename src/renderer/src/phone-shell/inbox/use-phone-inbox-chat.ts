import { useCallback, useMemo } from 'react'
import {
  readNativeChatDraftCache,
  writeNativeChatDraftCache
} from '@/components/native-chat/native-chat-draft-cache'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/native-chat-composer-draft-store'
import { translate } from '@/i18n/i18n'
import { switchActivePairedHost } from '@/web/web-paired-hosts'
import { useAppStore } from '@/store'
import { usePhoneNavigation } from '../phone-navigation-store'
import type { PhoneSession } from '../phone-sessions'
import { openPhoneSession } from '../phone-workbench-target'
import { phoneWorkspaceLabel, usePhoneProjects } from '../use-phone-projects'
import { usePhoneSessions } from '../use-phone-sessions'
import { getPhoneInboxHostApi, type PhoneInboxHostApi } from './phone-inbox-host-api'
import type { PhoneInboxEntry } from './phone-inbox-model'
import {
  openPhoneInboxChat,
  planPhoneInboxChat,
  type PhoneInboxChatDeps,
  type PhoneInboxChatRoute
} from './phone-inbox-open-chat'
import { usePhoneInboxSheet } from './phone-inbox-sheet-store'

/** The agent session a phone session shows; null for a terminal. */
function agentSessionIdOf(session: PhoneSession): string | null {
  const tab = useAppStore
    .getState()
    .unifiedTabsByWorktree[session.worktreeId]?.find((candidate) => candidate.id === session.tabId)
  return tab?.contentType === 'agent-session' ? tab.entityId : null
}

/** Appends the reply to what is already typed in the session's composer; it is never sent. */
function prefillComposer(session: PhoneSession, prompt: string): void {
  const sessionId = agentSessionIdOf(session)
  if (sessionId === null) {
    return
  }
  const scope = structuredAgentSessionDraftScopeKey(sessionId)
  const current = readNativeChatDraftCache(scope)
  writeNativeChatDraftCache(scope, current.trim() ? `${current.trimEnd()}\n\n${prompt}` : prompt)
}

export type PhoneInboxChat = {
  /** Where the reply goes; `other-server` means the app must be switched to that server first. */
  route: PhoneInboxChatRoute
  /** Opens the chat (or the New agent form) with the reply waiting, and closes the sheet. */
  open: (prompt: string) => void
  /** Makes the item's server the one the phone drives; the page reloads onto it. */
  switchToServer: () => void
}

/** The chat an inbox item's reply belongs in, wired to the phone's sessions and navigation. */
export function usePhoneInboxChat(entry: PhoneInboxEntry, api?: PhoneInboxHostApi): PhoneInboxChat {
  const sessions = usePhoneSessions()
  const { byWorkspaceId } = usePhoneProjects()
  const activeHostId =
    (api ?? getPhoneInboxHostApi()).hosts().find((host) => host.active)?.id ?? null
  const deps = useMemo<PhoneInboxChatDeps>(
    () => ({
      activeHostId,
      sessions,
      sessionIdOf: agentSessionIdOf,
      prefillComposer,
      openSession: (session) =>
        openPhoneSession(session, phoneWorkspaceLabel(byWorkspaceId.get(session.worktreeId))),
      pushNewAgent: (worktreeId, prompt) =>
        usePhoneNavigation.getState().push({
          kind: 'new-agent',
          worktreeId,
          title: translate('web.phoneInbox.newAgentTitle', 'New agent'),
          prompt
        }),
      closeSheet: () => usePhoneInboxSheet.getState().close()
    }),
    [activeHostId, sessions, byWorkspaceId]
  )
  const route = useMemo(() => planPhoneInboxChat(entry, deps), [entry, deps])
  const open = useCallback(
    (prompt: string) => void openPhoneInboxChat(entry, prompt, deps),
    [entry, deps]
  )
  const switchToServer = useCallback(
    () => void switchActivePairedHost(entry.hostId, () => window.location.reload()),
    [entry.hostId]
  )
  return { route, open, switchToServer }
}
