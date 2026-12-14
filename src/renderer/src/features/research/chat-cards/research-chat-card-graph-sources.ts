import { useCallback, useMemo } from 'react'
import { useAppStore } from '@/store'
import type { GraphView } from '../../../../../research-harness/research-graph-state.mjs'
import { listResearchGraphs } from '../research-graph-client'
import { noteResearchGraphWorkers } from '../research-graph-workers'
import { useChatCardPoll } from './use-chat-card-poll'
import type { ResearchChatCardScope } from './research-chat-card-sources'
import type {
  ResearchChatCard,
  ResearchChatCardChat,
  ResearchChatCardOf
} from './research-chat-card-types'

// Research graphs in the chat: a summary card for each graph this chat defined (one while it runs,
// another when it ends), and a decision card for each human node that waits on the person. A
// graph whose chat is gone shows in the project's general chat, as failed watch wake-ups do.

const GRAPHS_MS = 15_000
const NO_SESSIONS: ReadonlySet<string> = new Set()
const ENDED = new Set(['done', 'stopped', 'cancelled'])

function timeOf(iso: string | null | undefined, fallback: number): number {
  const time = iso ? Date.parse(iso) : Number.NaN
  return Number.isNaN(time) ? fallback : time
}

function graphBelongsHere(
  graph: GraphView,
  input: { sessionId: string; openSessionIds: ReadonlySet<string>; adoptsOrphans: boolean }
): boolean {
  if (graph.owner === input.sessionId) {
    return true
  }
  return input.adoptsOrphans && (graph.owner === null || !input.openSessionIds.has(graph.owner))
}

/** The cards of the project's graphs that belong in this chat. */
export function graphCards(
  graphs: readonly GraphView[],
  input: { sessionId: string; openSessionIds: ReadonlySet<string>; adoptsOrphans: boolean },
  now = Date.now()
): (ResearchChatCardOf<'graph'> | ResearchChatCardOf<'graph-node'>)[] {
  return graphs
    .filter((graph) => graphBelongsHere(graph, input))
    .flatMap((graph) => {
      const ended = ENDED.has(graph.state)
      const summary: ResearchChatCardOf<'graph'> = {
        // Why the end in the id: a summary dismissed while the graph ran comes back once it ends.
        id: ended
          ? `graph:${graph.id}:${graph.state}:${graph.revision}`
          : `graph:${graph.id}:active`,
        kind: 'graph',
        at: timeOf(ended ? graph.updatedAt : graph.createdAt, now),
        data: { graph }
      }
      const waiting = graph.nodes
        .filter((node) => node.state === 'waiting_person')
        .map((node): ResearchChatCardOf<'graph-node'> => ({
          id: `graph-node:${graph.id}:${node.id}:${node.attempts}`,
          kind: 'graph-node',
          at: timeOf(node.startedAt, now),
          data: {
            graph: { id: graph.id, name: graph.name },
            node,
            next: graph.nodes
              .filter((item) => item.dependsOn.includes(node.id))
              .map((item) => item.id)
          }
        }))
      return [summary, ...waiting]
    })
}

/** The project's graphs, read from the host that runs them, as this chat's cards. */
export function useGraphCards(
  chat: ResearchChatCardChat,
  scope: ResearchChatCardScope,
  enabled: boolean,
  refreshKey: number
): ResearchChatCard[] {
  const { hostId, workspaceId, sessionId } = chat
  const wanted = enabled && (scope.kinds.has('graph') || scope.kinds.has('graph-node'))
  const read = useCallback(async (): Promise<GraphView[]> => {
    const graphs = await listResearchGraphs({ hostId, workspaceId })
    noteResearchGraphWorkers({ hostId, workspaceId }, graphs)
    return graphs
  }, [hostId, workspaceId])
  const graphs = useChatCardPoll(wanted ? read : null, GRAPHS_MS, refreshKey)
  const openSessionIds = useAppStore((state) => state.unifiedTabsByWorktree[workspaceId])
  const open = useMemo(
    () => (openSessionIds ? new Set(openSessionIds.map((tab) => tab.entityId)) : NO_SESSIONS),
    [openSessionIds]
  )
  const kinds = scope.kinds
  return useMemo(
    () =>
      graphCards(graphs ?? [], {
        sessionId,
        openSessionIds: open,
        adoptsOrphans: scope.adoptsOrphanWatches
      }).filter((card) => kinds.has(card.kind)),
    [graphs, sessionId, open, scope.adoptsOrphanWatches, kinds]
  )
}
