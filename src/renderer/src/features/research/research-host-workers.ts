import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { structuredAgentSessionTargetForHost } from '@/runtime/structured-agent-session-owner'
import type { Tab } from '../../../../shared/tab-types'
import {
  RESEARCH_WORKERS_METHODS,
  type ResearchWorkerEntry,
  type ResearchWorkerState
} from '../../../../shared/research/research-inbox'
import { researchChatIsDesktopArtDirector } from './research-worker-chat-names'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'

// Chats a host started on its own as workers (docs/ASTER-MAC-OFF.md D2), such as the art director
// a Figure agent asks for. Their host lists each one as a tab like any chat; its worker ledger
// (`researchWorkers.list`) says which chats they are, so the hub, the sidebar and the Terminal page
// keep them out of the person's chats and show each under the chat that asked for it. A ledger row
// an older host wrote names no parent and is still a worker. A worker the person started (from the
// phone) is theirs, and stays a chat.

export type ResearchHostWorker = {
  sessionId: string
  kind: ResearchWorkerEntry['kind']
  label: string
  state: ResearchWorkerState
  /** The chat that asked for it; null on a row from a host before 1.4.3. */
  parentSessionId: string | null
  /** What it works on, project-relative: a figure as `<folder>/<slug>`. */
  target: string | null
}

type ScopeWorkers = { workers: readonly ResearchHostWorker[]; sessions: ReadonlySet<string> }
type ResearchHostWorkerScopesState = Readonly<Record<string, ScopeWorkers>>

const POLL_MS = 15_000
// Why a second read: a new worker's tab shows up before the host's ledger names its chat.
const SETTLE_MS = 4_000
const NONE: ReadonlySet<string> = new Set()
const NO_WORKERS: readonly ResearchHostWorker[] = []

/** The workers among a host's ledger rows: every chat Aster started that no person asked for. */
export function researchHostWorkersOf(
  entries: readonly ResearchWorkerEntry[]
): ResearchHostWorker[] {
  return entries.flatMap((entry) =>
    entry.chat && entry.startedBy !== 'person'
      ? [
          {
            sessionId: entry.chat.sessionId,
            kind: entry.kind,
            label: entry.label,
            state: entry.state,
            parentSessionId: entry.parentSessionId ?? null,
            target: entry.target ?? null
          }
        ]
      : []
  )
}

const useResearchHostWorkers = create<{ byScope: ResearchHostWorkerScopesState }>(() => ({
  byScope: {}
}))

/** Remembers what the host's ledger says for the workspace. */
export function noteResearchHostWorkers(
  scope: ResearchHubScope,
  entries: readonly ResearchWorkerEntry[]
): void {
  const workers = researchHostWorkersOf(entries)
  const key = researchHubChatKey(scope)
  const known = useResearchHostWorkers.getState().byScope[key]
  if (known && JSON.stringify(known.workers) === JSON.stringify(workers)) {
    return
  }
  const ids = workers.map((worker) => worker.sessionId)
  // Why keep the old set: a state change alone (working, then idle) must not redraw the chat lists.
  const sessions =
    known && ids.length === known.sessions.size && ids.every((id) => known.sessions.has(id))
      ? known.sessions
      : new Set(ids)
  useResearchHostWorkers.setState((state) => ({
    byScope: { ...state.byScope, [key]: { workers, sessions } }
  }))
}

/** The workspace's host worker chats as last read. */
export function researchHostWorkerSet(scope: ResearchHubScope): ReadonlySet<string> {
  return useResearchHostWorkers.getState().byScope[researchHubChatKey(scope)]?.sessions ?? NONE
}

export function useResearchHostWorkerSet(scope: ResearchHubScope | null): ReadonlySet<string> {
  const key = scope ? researchHubChatKey(scope) : null
  return useResearchHostWorkers((state) => (key ? state.byScope[key]?.sessions : undefined) ?? NONE)
}

/** Every workspace's host workers as last read, keyed like the hub's chats. */
export function useResearchHostWorkerScopes(): ResearchHostWorkerScopesState {
  return useResearchHostWorkers((state) => state.byScope)
}

export type ResearchHostWorkerScopes = ResearchHostWorkerScopesState

/** The same, outside React. */
export function researchHostWorkerScopesNow(): ResearchHostWorkerScopes {
  return useResearchHostWorkers.getState().byScope
}

/** The tab ids of a workspace's worker chats: the host's, and art directors this window started. */
export function researchHostWorkerTabIds(
  tabs: readonly Tab[],
  scopes: ResearchHostWorkerScopes,
  ownerOf: (tab: Tab) => string | null
): string[] {
  return tabs.flatMap((tab) => {
    const owner = tab.contentType === 'agent-session' ? ownerOf(tab) : null
    if (!owner) {
      return []
    }
    const key = researchHubChatKey({ hostId: owner, workspaceId: tab.worktreeId })
    return scopes[key]?.sessions.has(tab.entityId) || researchChatIsDesktopArtDirector(tab)
      ? [tab.id]
      : []
  })
}

/** The host workers that work for this chat, wherever they were read. */
export function useResearchHostWorkersFor(parentSessionId: string): readonly ResearchHostWorker[] {
  const byScope = useResearchHostWorkers((state) => state.byScope)
  return useMemo(() => {
    const found = Object.values(byScope).flatMap(({ workers }) =>
      workers.filter((worker) => worker.parentSessionId === parentSessionId)
    )
    return found.length ? found : NO_WORKERS
  }, [byScope, parentSessionId])
}

const reading = new Map<string, Promise<void>>()

/** One read of the workspace's ledger. A host with no worker service has none to hide. */
export function readResearchHostWorkers(scope: ResearchHubScope): Promise<void> {
  const target = structuredAgentSessionTargetForHost(scope.hostId)
  if (!target) {
    return Promise.resolve()
  }
  // Why one at a time: the hub and the sidebar both read the open project.
  const key = researchHubChatKey(scope)
  const running = reading.get(key)
  if (running) {
    return running
  }
  const read = callRuntimeRpc<{ workers: ResearchWorkerEntry[] }>(
    target,
    RESEARCH_WORKERS_METHODS.list,
    { worktree: `id:${scope.workspaceId}` },
    { timeoutMs: 10_000 }
  )
    .then((answer) => noteResearchHostWorkers(scope, answer.workers))
    // method_not_found on a host before 1.4.0, or its service not started yet: keep what we had.
    .catch(() => undefined)
    .finally(() => reading.delete(key))
  reading.set(key, read)
  return read
}

/** The scopes `useResearchHostWorkerReads` keyed its effect by, read back. */
function scopesOfKeys(keys: string): ResearchHubScope[] {
  const parsed: unknown = JSON.parse(keys)
  return Array.isArray(parsed)
    ? parsed.flatMap((entry: unknown) =>
        Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string'
          ? [{ hostId: entry[0], workspaceId: entry[1] }]
          : []
      )
    : []
}

/**
 * Reads the ledgers of these workspaces while they are on screen, and again whenever their chat
 * tabs change (`tabsKey`), so a worker's new tab stays out of the chat lists from the start.
 */
export function useResearchHostWorkerReads(
  scopes: readonly ResearchHubScope[],
  tabsKey: unknown = 0
): void {
  // Why a string: callers build the list on every render; the reads restart only when it changes.
  const keys = JSON.stringify(scopes.map((scope) => [scope.hostId, scope.workspaceId]))
  useEffect(() => {
    const owners = scopesOfKeys(keys)
    if (owners.length === 0) {
      return
    }
    const run = (): void => {
      for (const owner of owners) {
        void readResearchHostWorkers(owner)
      }
    }
    run()
    const settle = setTimeout(run, SETTLE_MS)
    const stop = installWindowVisibilityInterval({ run, intervalMs: POLL_MS })
    return () => {
      clearTimeout(settle)
      stop()
    }
  }, [keys, tabsKey])
}

/** Test seam. */
export function forgetResearchHostWorkers(): void {
  useResearchHostWorkers.setState({ byScope: {} })
}
