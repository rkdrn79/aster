import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { refreshStructuredSessionTabs } from '@/lib/activate-ai-vault-structured-session'
import { useAppStore } from '@/store'
import { resolveTerminalTabActivityStatus } from '@/components/tab-bar/terminal-tab-activity-status'
import { listResearchGraphs } from './research-graph-client'
import { noteResearchGraphWorkers } from './research-graph-workers'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import {
  closeResearchHubChatOnHost,
  markResearchHubChatClosing,
  researchHubClosedChatDetails
} from './research-hub-chat-close'
import { markResearchHubReconciled, researchHubReconciled } from './research-hub-chat-reconciled'
import {
  forgetResearchHubClosedChat,
  rememberResearchHubClosedChat,
  saveResearchHubChatTabs
} from './research-hub-chat-tabs'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'
import { researchHubStripViewNow, type ResearchHubStripView } from './research-hub-strip-source'
import { useResearchLibrary } from './research-library-store'
import { useResearchRecords } from './research-records-store'
import { researchChatWaitingCount } from './research-watch-owner-client'

// The 1.4.2 upgrade, once per project. 1.4.1's × only hid a hub chat, so its host may still list
// chats the strip left out. Idle ones are closed on their host and listed under Closed, where a
// click opens them again. A chat that is working right now, or still owns active job or Run
// watches (a sweep's members among them), stays open and joins the strip, so its results keep
// going to it rather than waiting as a card. From then on the strip and the host agree.

export type ResearchHubReconcileDeps = {
  /** Asks the project's host for its chats; false when it cannot be asked now. */
  refresh: (scope: ResearchHubScope) => Promise<boolean>
  /** What the app holds after the refresh; null until the records that sort chats are loaded. */
  view: (scope: ResearchHubScope) => ResearchHubStripView | null
  /** Working or waiting on the person: closing it would stop it. */
  busy: (tab: ResearchChatSessionTab) => boolean
  /** It owns active watches (sweeps too); true as well when its host cannot say. */
  watching: (scope: ResearchHubScope, tab: ResearchChatSessionTab) => Promise<boolean>
  closeOnHost: (tab: ResearchChatSessionTab) => Promise<boolean>
  /** Says once how many chats moved to Closed. */
  notify: (count: number) => void
}

const RETRY_MS = 20_000
const running = new Set<string>()
const lastTry = new Map<string, number>()

async function refreshNow(scope: ResearchHubScope): Promise<boolean> {
  try {
    await refreshStructuredSessionTabs(scope.workspaceId)
  } catch {
    return false
  }
  // Why: a graph's worker chats are not the person's; the strip must know them before it closes any.
  await listResearchGraphs(scope).then(
    (graphs) => noteResearchGraphWorkers(scope, graphs),
    () => undefined
  )
  await Promise.all([useResearchRecords.getState().load(), useResearchLibrary.getState().load()])
  return true
}

function busyNow(tab: ResearchChatSessionTab): boolean {
  const state = useAppStore.getState()
  const status = resolveTerminalTabActivityStatus({
    tab: { id: tab.id, title: tab.label, launchAgent: undefined },
    agentStatusByPaneKey: state.agentStatusByPaneKey,
    agentStatusEpoch: state.agentStatusEpoch,
    runtimePaneTitlesByTabId: state.runtimePaneTitlesByTabId,
    ptyIdsByTabId: state.ptyIdsByTabId,
    terminalLayout: state.terminalLayoutsByTabId?.[tab.id]
  })
  return status === 'working' || status === 'monitoring' || status === 'permission'
}

const defaultDeps: ResearchHubReconcileDeps = {
  refresh: refreshNow,
  view: (scope) =>
    useResearchRecords.getState().document && useResearchLibrary.getState().document
      ? researchHubStripViewNow(scope, { reconciled: false })
      : null,
  busy: busyNow,
  watching: (scope, tab) =>
    researchChatWaitingCount(scope, tab.entityId).then(
      ({ jobs, runs }) => jobs + runs > 0,
      // Why keep it: a chat whose watches cannot be read may still be waiting on them.
      () => true
    ),
  closeOnHost: closeResearchHubChatOnHost,
  notify: (count) => {
    toast(
      translate(
        'research.hub.tabs.movedToClosed',
        '{{count}} older chats moved to Closed in the sidebar',
        { count, defaultValue_one: '{{count}} older chat moved to Closed in the sidebar' }
      )
    )
  }
}

/**
 * Settles a project once its host has answered: idle hub chats outside the strip close on their
 * host and go under Closed, newest first; busy or watching ones join the strip. Nothing happens while the host
 * cannot be asked; the hub tries again later.
 */
export async function reconcileResearchHubChats(
  scope: ResearchHubScope,
  deps: ResearchHubReconcileDeps = defaultDeps,
  now = Date.now()
): Promise<'done' | 'waiting'> {
  const key = researchHubChatKey(scope)
  if (researchHubReconciled(scope)) {
    return 'done'
  }
  if (running.has(key) || now - (lastTry.get(key) ?? -Infinity) < RETRY_MS) {
    return 'waiting'
  }
  running.add(key)
  lastTry.set(key, now)
  try {
    const view = (await deps.refresh(scope)) ? deps.view(scope) : null
    if (researchHubReconciled(scope)) {
      return 'done'
    }
    if (!view) {
      return 'waiting'
    }
    const byId = new Map(view.chats.map((tab) => [tab.entityId, tab]))
    const pending = view.pending.flatMap((id) => byId.get(id) ?? [])
    const watching = await Promise.all(pending.map((tab) => deps.watching(scope, tab)))
    const keep = pending.filter((tab, index) => deps.busy(tab) || watching[index])
    const close = pending.filter((tab) => !keep.includes(tab))
    if (researchHubReconciled(scope)) {
      return 'done'
    }
    // Why before the closes: once settled, the strip takes any chat its host still lists.
    for (const tab of close) {
      markResearchHubChatClosing(tab.entityId)
    }
    const strip = [...view.strip, ...keep.map((tab) => tab.entityId)]
    saveResearchHubChatTabs(scope, strip)
    markResearchHubReconciled(scope, now)
    // Oldest first, so the newest ends on top of Closed.
    for (const tab of close.toReversed()) {
      rememberResearchHubClosedChat(scope, {
        sessionId: tab.entityId,
        index: strip.length,
        ...researchHubClosedChatDetails(tab, now)
      })
    }
    const closed = await Promise.all(close.map((tab) => deps.closeOnHost(tab)))
    close.forEach((tab, index) => {
      if (!closed[index]) {
        forgetResearchHubClosedChat(scope, tab.entityId)
      }
    })
    const count = closed.filter(Boolean).length
    if (count > 0) {
      deps.notify(count)
    }
    return 'done'
  } finally {
    running.delete(key)
  }
}

/** For tests: forgets the retry clock. */
export function resetResearchHubReconcileForTests(): void {
  running.clear()
  lastTry.clear()
}
