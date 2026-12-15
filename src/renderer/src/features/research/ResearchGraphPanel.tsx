import { useCallback, useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { ResearchPanelToolbar } from './ResearchPanelToolbar'
import { useAppStore } from '@/store'
import type { GraphView } from '../../../../research-harness/research-graph-state.mjs'
import { useChatCardPoll } from './chat-cards/use-chat-card-poll'
import { GraphNodeBox, GraphNodeDetail } from './ResearchGraphNode'
import { useResearchPanelHost, usePublishResearchPanelSubject } from './research-panel-host'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import { noteResearchGraphWorkers } from './research-graph-workers'
import {
  graphStateLabel,
  graphVerdictLabel,
  listResearchGraphs,
  type ResearchGraphScope
} from './research-graph-client'

const POLL_MS = 10_000

function GraphLayers({
  graph,
  scope,
  onChanged
}: {
  graph: GraphView
  scope: ResearchGraphScope
  onChanged: () => void
}): React.JSX.Element {
  const byId = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = (selectedId && byId.get(selectedId)) || null
  const { counts } = graph
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 pt-3 pb-2 text-xs">
        <span className="text-muted-foreground">{graphStateLabel(graph.state)}</span>
        <span className="font-mono tabular-nums text-muted-foreground">
          {translate('research.graph.counts', '{{done}}/{{total}} done', {
            done: counts.done,
            total: counts.total
          })}
        </span>
        {/* Why only at the end: a running graph is not verified yet by definition. */}
        {graph.state === 'running' || graph.state === 'needs_repair' ? null : (
          <span
            className={cn(
              graph.verdict === 'verify_failed' ? 'text-destructive' : 'text-muted-foreground'
            )}
          >
            {graphVerdictLabel(graph.verdict)}
          </span>
        )}
        {graph.topology.criticalPath.length > 1 ? (
          <span className="min-w-0 truncate font-mono text-2xs text-muted-foreground">
            {translate('research.graph.criticalPath', 'Critical path')}{' '}
            {graph.topology.criticalPath.join(' → ')}
          </span>
        ) : null}
      </div>
      <ol
        aria-label={translate('research.graph.layers', 'Layers')}
        className="scrollbar-sleek flex min-h-0 flex-1 items-start gap-3 overflow-auto px-4 pb-4"
      >
        {graph.topology.layers.map((ids, index) => (
          <li key={ids.join(',')} className="flex w-44 shrink-0 flex-col gap-2">
            <p className="px-1 text-2xs text-muted-foreground">
              {translate('research.graph.layer', 'Layer {{n}}', { n: index + 1 })}
            </p>
            {ids.map((id) => {
              const node = byId.get(id)
              return node ? (
                <GraphNodeBox
                  key={id}
                  node={node}
                  selected={selectedId === id}
                  onSelect={() => setSelectedId(selectedId === id ? null : id)}
                />
              ) : null
            })}
          </li>
        ))}
      </ol>
      {selected ? (
        <GraphNodeDetail graph={graph} node={selected} scope={scope} onChanged={onChanged} />
      ) : null}
    </div>
  )
}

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
  const [error, setError] = useState<string | null>(null)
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
      setError(cause instanceof Error ? cause.message : String(cause))
      throw cause
    }
  }, [scope])
  const graphs = useChatCardPoll(host?.visible === false ? null : read, POLL_MS, refresh)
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
        <p role="alert" className="p-4 text-xs text-destructive">
          {translate('research.graph.loadFailed', 'The graphs could not be read. {{reason}}', {
            reason: error
          })}
        </p>
      ) : !graphs ? (
        <p role="status" className="p-4 text-xs text-muted-foreground">
          {translate('research.graph.loading', 'Reading graphs…')}
        </p>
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
          onChanged={() => setRefresh((value) => value + 1)}
        />
      )}
    </div>
  )
}
