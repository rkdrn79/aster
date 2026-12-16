import { toast } from 'sonner'
import { chatDeepLink, type ChatDeepLink } from '../../../../shared/chat-share-link'
import { parseExecutionHostId } from '../../../../shared/execution-host'
import type { Tab } from '../../../../shared/tab-types'
import { translate } from '@/i18n/i18n'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { runtimeHostConnectionStateForEntry } from '@/runtime/runtime-host-connection-state'
import { structuredAgentSessionOwnerForTab } from '@/runtime/structured-agent-session-owner'
import { openSubagentTab } from '@/components/tab-bar/subagent-tab-open'
import { nativeChatHostOutageKind } from '@/components/native-chat/use-native-chat-host-outage'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { WorktreeRuntimeOwnerState } from '@/lib/worktree-runtime-owner-state'

/** How long a link waits for a restored session or a reconnecting server before it says so. */
export const CHAT_LINK_WAIT_MS = 20_000

export type ChatLinkState = WorktreeRuntimeOwnerState &
  Pick<
    AppState,
    'unifiedTabsByWorktree' | 'runtimeStatusByEnvironmentId' | 'terminalStartupRestorationReady'
  >

export type ChatLinkVerdict =
  | { kind: 'open'; tab: Tab }
  /** The session or the server is still coming up; ask again when the app state changes. */
  | { kind: 'wait' }
  | { kind: 'host-offline' }
  | { kind: 'unknown-host' }
  | { kind: 'unknown-chat' }

/** The host a chat tab belongs to, as the link names it. */
export function chatLinkHostId(state: ChatLinkState, tab: Tab): string | null {
  return (
    structuredAgentSessionOwnerForTab(state, tab) ??
    getResolvedExecutionHostIdForWorktree(state, tab.worktreeId)
  )
}

/** The link for a chat, or null when no host is known to own it. */
export function researchChatLinkFor(tab: Tab): string | null {
  const hostId = chatLinkHostId(useAppStore.getState(), tab)
  if (tab.contentType !== 'agent-session' || !tab.entityId || !hostId) {
    return null
  }
  return chatDeepLink({ hostId, workspaceId: tab.worktreeId, sessionId: tab.entityId })
}

/** Copies the chat's `aster://chat/…` link, or says why it cannot. */
export async function copyResearchChatLink(tab: Tab): Promise<void> {
  const href = researchChatLinkFor(tab)
  if (!href) {
    toast.error(
      translate('research.chatLink.noHost', 'This chat has no server yet, so it has no link.')
    )
    return
  }
  try {
    await window.api.ui.writeClipboardText(href)
    toast.success(translate('research.chatLink.copied', 'Chat link copied'))
  } catch {
    toast.error(translate('research.chatLink.copyFailed', 'The link could not be copied.'))
  }
}

/** Whether the server a link names answers, is coming up, or is not one this Aster knows. */
function hostVerdict(
  state: ChatLinkState,
  hostId: string,
  settled: boolean
): 'ready' | 'wait' | 'host-offline' | 'unknown-host' {
  const host = parseExecutionHostId(hostId)
  if (!host) {
    return 'unknown-host'
  }
  if (host.kind !== 'runtime') {
    return 'ready'
  }
  const known = (state.runtimeEnvironments ?? []).some(
    (environment) => environment.id === host.environmentId
  )
  if (!known) {
    return state.runtimeEnvironmentCatalogHydrated || settled ? 'unknown-host' : 'wait'
  }
  const outage = nativeChatHostOutageKind(
    runtimeHostConnectionStateForEntry(state.runtimeStatusByEnvironmentId.get(host.environmentId))
  )
  if (outage === null) {
    return 'ready'
  }
  return outage === 'offline' || settled ? 'host-offline' : 'wait'
}

/**
 * What a chat link should do right now, from the app's state alone. `settled` is the end of the
 * wait: whatever is still loading then counts as missing.
 */
export function resolveResearchChatLink(
  state: ChatLinkState,
  link: ChatDeepLink,
  settled = false
): ChatLinkVerdict {
  const host = hostVerdict(state, link.hostId, settled)
  if (host === 'unknown-host' || host === 'host-offline') {
    return { kind: host }
  }
  const tabs = state.unifiedTabsByWorktree[link.workspaceId]
  const tab = tabs?.find(
    (candidate) =>
      candidate.contentType === 'agent-session' &&
      candidate.entityId === link.sessionId &&
      chatLinkHostId(state, candidate) === link.hostId
  )
  if (tab && host === 'ready') {
    return { kind: 'open', tab }
  }
  if (host === 'wait') {
    return { kind: 'wait' }
  }
  // Why a wait for a missing session: restored tabs and a server's mirrored chats arrive after launch.
  const loading = !state.terminalStartupRestorationReady || (!tabs && link.hostId !== 'local')
  return loading && !settled ? { kind: 'wait' } : { kind: 'unknown-chat' }
}

function chatLinkProblemText(kind: 'host-offline' | 'unknown-host' | 'unknown-chat'): string {
  switch (kind) {
    case 'host-offline':
      return translate(
        'research.chatLink.hostOffline',
        'The server for this chat is not connected. Connect it, then open the link again.'
      )
    case 'unknown-host':
      return translate(
        'research.chatLink.unknownHost',
        'This chat link points to a server this Aster does not know.'
      )
    case 'unknown-chat':
      return translate(
        'research.chatLink.unknownChat',
        'This chat is not here. It may belong to another computer, or it was deleted.'
      )
  }
}

let cancelPendingLink: (() => void) | null = null

/**
 * Opens a chat link: the chat becomes a hub tab in its project, switching project when needed.
 * Waits briefly for a restored session or a reconnecting server; otherwise says plainly why not.
 * Returns the verdict it acted on.
 */
export function openResearchChatLink(
  link: ChatDeepLink,
  options: { waitMs?: number } = {}
): Promise<ChatLinkVerdict['kind']> {
  cancelPendingLink?.()
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null
    let unsubscribe: (() => void) | null = null
    function finish(verdict: Exclude<ChatLinkVerdict, { kind: 'wait' }>): void {
      if (timer) {
        clearTimeout(timer)
      }
      unsubscribe?.()
      cancelPendingLink = null
      if (verdict.kind === 'open') {
        openSubagentTab(verdict.tab)
        resolve('open')
        return
      }
      toast.error(chatLinkProblemText(verdict.kind), { id: 'research-chat-link' })
      resolve(verdict.kind)
    }
    function check(): void {
      const verdict = resolveResearchChatLink(useAppStore.getState(), link)
      if (verdict.kind !== 'wait') {
        finish(verdict)
      }
    }
    cancelPendingLink = () => {
      if (timer) {
        clearTimeout(timer)
      }
      unsubscribe?.()
      resolve('wait')
    }
    const first = resolveResearchChatLink(useAppStore.getState(), link)
    if (first.kind !== 'wait') {
      finish(first)
      return
    }
    unsubscribe = useAppStore.subscribe(check)
    timer = setTimeout(() => {
      const last = resolveResearchChatLink(useAppStore.getState(), link, true)
      finish(last.kind === 'wait' ? { kind: 'unknown-chat' } : last)
    }, options.waitMs ?? CHAT_LINK_WAIT_MS)
  })
}
