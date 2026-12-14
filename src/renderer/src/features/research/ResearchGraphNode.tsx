import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type {
  GraphNodeView,
  GraphView
} from '../../../../research-harness/research-graph-state.mjs'
import { DEFAULT_NODE_CATEGORY } from '../../../../research-harness/research-graph-schema.mjs'
import { harnessExperimentSlug } from './use-research-harness-experiment'
import { bindResearchHubChat } from './research-hub-chat'
import { openResearchView } from './research-navigation'
import { openResearchPanel } from './research-panel-dock-store'
import { useResearchRecords } from './research-records-store'
import { INSET_WELL, RAISED_CARD } from './research-surface-classes'
import {
  cancelResearchGraphNode,
  GRAPH_NODE_DOT,
  graphAgeText,
  graphNodeKindLabel,
  graphNodeStateLabel,
  retryResearchGraphNode,
  type ResearchGraphScope
} from './research-graph-client'

// One node of a research graph in the Graph panel: its box in a layer, and its detail with the
// actions the person can take (open its worker or Run, retry it, cancel it).

const RETRYABLE = new Set(['failed', 'blocked', 'cancelled'])
const CANCELLABLE = new Set(['pending', 'ready', 'running', 'waiting_person'])
const EASE = 'transition-colors duration-(--duration-fast) ease-out-quint'

function nodeRing(node: GraphNodeView): string {
  if (node.state === 'failed' || node.state === 'blocked') {
    return 'ring-destructive/60'
  }
  if (node.stuckSeconds) {
    return 'ring-status-warning'
  }
  return node.critical ? 'ring-foreground/35' : 'ring-foreground/8'
}

export function GraphNodeBox({
  node,
  selected,
  onSelect
}: {
  node: GraphNodeView
  selected: boolean
  onSelect: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      data-graph-node={node.id}
      data-state={node.state}
      data-critical={node.critical ? '' : undefined}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex w-full flex-col gap-1 rounded-lg bg-card px-3 py-2 text-left ring-1',
        EASE,
        nodeRing(node),
        selected ? 'bg-accent/60' : 'hover:bg-accent/35',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden
          className={cn('size-1.5 shrink-0 rounded-full', GRAPH_NODE_DOT[node.state])}
        />
        <span className="min-w-0 truncate font-mono text-xs">{node.id}</span>
        <span className="ml-auto shrink-0 text-2xs text-muted-foreground">
          {graphNodeKindLabel(node.kind)}
          {node.human ? ` · ${translate('research.graph.person', 'person')}` : ''}
        </span>
      </span>
      <span className="flex min-w-0 items-baseline gap-2 text-2xs text-muted-foreground">
        <span
          className={cn(
            node.state === 'failed' || node.state === 'blocked' ? 'text-destructive' : undefined
          )}
        >
          {graphNodeStateLabel(node.state)}
        </span>
        {node.stuckSeconds ? (
          <span className="text-status-warning">
            {translate('research.graph.stuck', 'No progress for {{age}}', {
              age: graphAgeText(node.stuckSeconds)
            })}
          </span>
        ) : null}
        {node.attempts > 1 ? (
          <span className="ml-auto font-mono tabular-nums">
            {translate('research.graph.attempts', '{{count}} tries', { count: node.attempts })}
          </span>
        ) : null}
      </span>
      {node.dependsOn.length ? (
        <span className="truncate font-mono text-3xs text-muted-foreground">
          {translate('research.graph.after', 'after {{nodes}}', {
            nodes: node.dependsOn.join(', ')
          })}
        </span>
      ) : null}
    </button>
  )
}

export function GraphNodeDetail({
  graph,
  node,
  scope,
  onChanged
}: {
  graph: GraphView
  node: GraphNodeView
  scope: ResearchGraphScope
  onChanged: () => void
}): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const experiments = useResearchRecords((state) => state.document?.experiments)
  const runExperiment = useMemo(() => {
    const slug = node.run?.split('/')[0]
    return experiments?.find(
      (entry) =>
        entry.workspaceId === scope.workspaceId &&
        entry.hostId === scope.hostId &&
        harnessExperimentSlug(entry) === slug
    )
  }, [experiments, node.run, scope])

  async function act(action: typeof retryResearchGraphNode): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await action(scope, { graph: graph.id, node: node.id })
      onChanged()
    } catch (cause) {
      setError(
        translate('research.graph.actionFailed', 'That did not work. {{reason}}', {
          reason: cause instanceof Error ? cause.message : String(cause)
        })
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-label={translate('research.graph.nodeDetail', 'Node {{node}}', { node: node.id })}
      className={cn(RAISED_CARD, 'mx-4 mb-4 space-y-2 px-4 py-3')}
    >
      <div className="flex items-baseline gap-2">
        <span
          aria-hidden
          className={cn('size-1.5 shrink-0 self-center rounded-full', GRAPH_NODE_DOT[node.state])}
        />
        <span className="font-mono text-[13px]">{node.id}</span>
        <span className="text-xs text-muted-foreground">
          {graphNodeKindLabel(node.kind)} · {graphNodeStateLabel(node.state)}
          {node.category && node.category !== DEFAULT_NODE_CATEGORY[node.kind]
            ? ` · ${node.category}`
            : ''}
        </span>
      </div>
      {node.prompt ? (
        <p className={cn(INSET_WELL, 'line-clamp-4 whitespace-pre-wrap px-3 py-2 text-xs')}>
          {node.prompt}
        </p>
      ) : null}
      {node.reason ? (
        <p
          className={cn(
            'text-xs',
            node.state === 'failed' || node.state === 'blocked'
              ? 'text-destructive'
              : 'text-muted-foreground'
          )}
        >
          {node.reason}
        </p>
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        {node.writeScope.length ? (
          <>
            <dt className="text-muted-foreground">{translate('research.graph.scope', 'Writes')}</dt>
            <dd className="min-w-0 truncate font-mono text-2xs">{node.writeScope.join(', ')}</dd>
          </>
        ) : null}
        {node.run ? (
          <>
            <dt className="text-muted-foreground">{translate('research.graph.run', 'Run')}</dt>
            <dd className="min-w-0 truncate font-mono text-2xs">
              {node.run}
              {node.server ? ` · ${node.server}` : ''}
              {node.gpu
                ? ` · ${translate('research.graph.gpus', 'GPUs: {{count}}', { count: node.gpu })}`
                : ''}
            </dd>
          </>
        ) : null}
        {node.criteria ? (
          <>
            <dt className="text-muted-foreground">
              {translate('research.graph.criteria', 'Criteria')}
            </dt>
            <dd className="min-w-0 font-mono text-2xs">
              {Object.entries(node.criteria)
                .map(([id, read]) => `${id}: ${read.status}`)
                .join(' · ')}
            </dd>
          </>
        ) : null}
      </dl>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-1" aria-busy={busy}>
        {node.workerSessionId ? (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              bindResearchHubChat(scope, node.workerSessionId)
              openResearchView('research-hub')
            }}
          >
            {translate('research.graph.openWorker', 'Open worker')}
          </Button>
        ) : null}
        {node.run && runExperiment ? (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => openResearchPanel({ kind: 'runs', target: runExperiment.id })}
          >
            {translate('research.graph.openRun', 'Open Run')}
          </Button>
        ) : null}
        {CANCELLABLE.has(node.state) ? (
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => void act(cancelResearchGraphNode)}
          >
            {translate('research.graph.cancel', 'Cancel')}
          </Button>
        ) : null}
        {RETRYABLE.has(node.state) ? (
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => void act(retryResearchGraphNode)}
          >
            {translate('research.graph.retry', 'Retry')}
          </Button>
        ) : null}
      </div>
    </section>
  )
}
