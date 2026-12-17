import { useEffect } from 'react'
import { create } from 'zustand'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import type { GraphView } from '../../../../research-harness/research-graph-state.mjs'
import { listResearchGraphs, type ResearchGraphScope } from './research-graph-client'

// The chats Aster starts for research graph nodes are workers, not the person's conversations:
// the hub keeps them out of its chat list (and never picks one as its own chat). Their session
// ids come from the graphs the host runs; every read of the graphs (panel, cards, this poll)
// refreshes them.

const POLL_MS = 15_000
const NONE: ReadonlySet<string> = new Set()

const useResearchGraphWorkers = create<{ byScope: Readonly<Record<string, ReadonlySet<string>>> }>(
  () => ({ byScope: {} })
)

function scopeKey(scope: ResearchGraphScope): string {
  return JSON.stringify([scope.hostId, scope.workspaceId])
}

/** The worker chats last read for the workspace, without asking its host again. */
export function useResearchGraphWorkerSet(scope: ResearchGraphScope | null): ReadonlySet<string> {
  const key = scope ? scopeKey(scope) : null
  return useResearchGraphWorkers((state) => (key ? (state.byScope[key] ?? NONE) : NONE))
}

/** Every workspace's worker chats as last read, keyed like the hub's chats. */
export function useResearchGraphWorkerScopes(): Readonly<Record<string, ReadonlySet<string>>> {
  return useResearchGraphWorkers((state) => state.byScope)
}

/** The worker chats last read for the workspace, outside React. */
export function researchGraphWorkerSet(scope: ResearchGraphScope): ReadonlySet<string> {
  return useResearchGraphWorkers.getState().byScope[scopeKey(scope)] ?? NONE
}

/** Remembers the worker chats of these graphs for the workspace. */
export function noteResearchGraphWorkers(
  scope: ResearchGraphScope,
  graphs: readonly GraphView[]
): void {
  const ids = new Set(
    graphs.flatMap((graph) => graph.nodes.flatMap((node) => node.workerSessionIds ?? []))
  )
  const key = scopeKey(scope)
  const known = useResearchGraphWorkers.getState().byScope[key] ?? NONE
  if (ids.size === known.size && [...ids].every((id) => known.has(id))) {
    return
  }
  useResearchGraphWorkers.setState((state) => ({ byScope: { ...state.byScope, [key]: ids } }))
}

/**
 * The worker chats of the workspace's graphs, read again while the hub is open and whenever the
 * workspace's chat tabs change (`tabsKey`), so a worker's new tab is hidden as soon as it appears.
 */
export function useResearchGraphWorkerSessions(
  scope: ResearchGraphScope | null,
  tabsKey = 0
): ReadonlySet<string> {
  const key = scope ? scopeKey(scope) : null
  const hostId = scope?.hostId
  const workspaceId = scope?.workspaceId
  useEffect(() => {
    if (!hostId || !workspaceId) {
      return
    }
    const owner = { hostId, workspaceId }
    const run = (): void => {
      // A host that predates graphs answers method-not-found; it has no workers to hide.
      void listResearchGraphs(owner).then(
        (graphs) => noteResearchGraphWorkers(owner, graphs),
        () => undefined
      )
    }
    run()
    return installWindowVisibilityInterval({ run, intervalMs: POLL_MS })
  }, [hostId, workspaceId, tabsKey])
  return useResearchGraphWorkers((state) => (key ? (state.byScope[key] ?? NONE) : NONE))
}
