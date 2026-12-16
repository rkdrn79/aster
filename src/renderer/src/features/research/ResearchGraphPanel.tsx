import { useCallback, useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { ResearchPanelToolbar } from './ResearchPanelToolbar'
import { useAppStore } from '@/store'
import type { GraphView } from '../../../../research-harness/research-graph-state.mjs'
import { useChatCardPoll } from './chat-cards/use-chat-card-poll'
import { GraphLayers } from './ResearchGraphLayers'
import {
  isHostUnreachableCause,
  researchHostOfflineText,
  researchRecordsPollMs
} from './research-host-records'
import { useResearchPanelHost, usePublishResearchPanelSubject } from './research-panel-host'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import { noteResearchGraphWorkers } from './research-graph-workers'
import { listResearchGraphs, type ResearchGraphScope } from './research-graph-client'

const POLL_MS = 10_000

/** The Graph panel: the project's research graphs, nodes by layer with their state and the critical path. */
export function ResearchGraphPanel(): React.JSX.Element {
  const context = useAppStore(
    useShallow((state) => {
      const found = selectResearchWorkspaceContext(state)
      return { hostId: found.hostId, workspaceId: found.workspaceId }
    })
  )
  const scope = useMemo<ResearchGraphScope | null>(
    () =>
      context.hostId && context.workspaceId
        ? { hostId: context.hostId, workspaceId: context.workspaceId }
        : null,
    [context.hostId, context.workspaceId]
  )
  const host = useResearchPanelHost()
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState<{ message: string; offline: boolean } | null>(null)
  const read = useCallback(async (): Promise<GraphView[]> => {
    if (!scope) {
      return []
    }
    try {
      const graphs = await listResearchGraphs(scope)
      noteResearchGraphWorkers(scope, graphs)
      setError(null)
      return graphs
    } catch (cause) {
      setError({
        message: cause instanceof Error ? cause.message : String(cause),
        offline: isHostUnreachableCause(cause)
      })
      throw cause
    }
  }, [scope])
  const graphs = useChatCardPoll(
    host?.visible === false ? null : read,
    researchRecordsPollMs(context.hostId ?? 'local', POLL_MS),
    refresh
  )
  const [pickedId, setPickedId] = useState<string | null>(host?.target ?? null)
  useEffect(() => {
    if (host?.target) {
      setPickedId(host.target)
    }
  }, [host?.target, host?.revision])
  const graph =
    graphs?.find((item) => item.id === pickedId) ??
    graphs?.find((item) => item.state !== 'done' && item.state !== 'cancelled') ??
    graphs?.[0] ??
    null
  usePublishResearchPanelSubject(graph ? `graph "${graph.id}"` : null)

  const picker =
    graphs && graphs.length > 1 ? (
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className={host ? 'sr-only' : undefined}>
          {translate('research.graph.pick', 'Graph')}
        </span>
        <select
          className="h-7 max-w-48 rounded-md bg-muted/70 px-2 text-xs text-foreground"
          value={graph?.id ?? ''}
          onChange={(event) => setPickedId(event.target.value)}
        >
          {graphs.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
    ) : null
  const heading = graph ? graph.name : translate('research.panels.kind.graph', 'Graph')

  return (
    <div className="flex h-full min-h-0 flex-col" data-research-graph-panel="">
      {host ? (
        // Why no header: the tab says Graph; the picker (or the graph's name) sits in its tab bar.
        <>
          <h2 className="sr-only">{heading}</h2>
          <ResearchPanelToolbar order={10}>
            {picker ??
              (graph ? (
                <span className="max-w-48 truncate px-1 text-xs text-muted-foreground">
                  {graph.name}
                </span>
              ) : null)}
          </ResearchPanelToolbar>
        </>
      ) : (
        <header className="flex items-center gap-3 px-4 pt-3">
          <h2 className="min-w-0 truncate text-[13px] font-medium">{heading}</h2>
          {picker ? <div className="ml-auto">{picker}</div> : null}
        </header>
      )}
      {error && !graphs ? (
        error.offline ? (
          // Why quiet: a server that is not connected is not a failure of the graphs.
          <p role="status" className="p-4 text-xs text-muted-foreground">
            {researchHostOfflineText()}
          </p>
        ) : (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 p-4 text-xs text-destructive"
          >
            <span>
              {translate('research.graph.loadFailed', 'The graphs could not be read. {{reason}}', {
                reason: error.message
              })}
            </span>
            <Button size="xs" variant="ghost" onClick={() => setRefresh((value) => value + 1)}>
              {translate('research.graph.retry', 'Retry')}
            </Button>
          </div>
        )
      ) : !graphs ? (
        <div role="status" aria-busy="true" className="flex gap-3 p-4">
          <span className="sr-only">{translate('research.graph.loading', 'Reading graphs…')}</span>
          {[0, 1, 2].map((layer) => (
            <div key={layer} className="w-44 space-y-2">
              <div className="h-3 w-12 animate-pulse rounded bg-muted motion-reduce:animate-none" />
              <div className="h-14 animate-pulse rounded-lg bg-muted/70 motion-reduce:animate-none" />
              {layer === 1 ? (
                <div className="h-14 animate-pulse rounded-lg bg-muted/70 motion-reduce:animate-none" />
              ) : null}
            </div>
          ))}
        </div>
      ) : !graph || !scope ? (
        <div className="space-y-1 p-4 text-xs">
          <p>{translate('research.graph.empty', 'No research graphs in this project yet')}</p>
          <p className="text-muted-foreground">
            {translate(
              'research.graph.emptyHint',
              'Ask the agent to plan the work as a graph. Aster runs it from here, and the chat hears when nodes fail or the graph ends.'
            )}
          </p>
        </div>
      ) : (
        <GraphLayers
          key={graph.id}
          graph={graph}
          scope={scope}
          stale={error !== null}
          onChanged={() => setRefresh((value) => value + 1)}
        />
      )}
    </div>
  )
}
