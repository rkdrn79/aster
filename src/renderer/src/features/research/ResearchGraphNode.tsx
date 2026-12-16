import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type {
  GraphNodeView,
  GraphView
} from '../../../../research-harness/research-graph-state.mjs'
import { DEFAULT_NODE_CATEGORY } from '../../../../research-harness/research-graph-schema.mjs'
import { useResearchRecords } from './research-records-store'
import { INSET_WELL, RAISED_CARD } from './research-surface-classes'
import {
  GRAPH_NODE_DOT,
  graphAgeText,
  graphNodeKindLabel,
  graphNodeStateLabel,
  type ResearchGraphScope
} from './research-graph-client'
import { graphNodeActions, graphNodeExperimentId } from './research-graph-node-actions'
import { researchRelativeTime } from './research-relative-time'
import { RowContextMenu, RowMoreMenu } from './ResearchRowActionMenus'
import { researchErrorText } from './research-error-text'

// One node of a research graph in the Graph panel: its box in a layer, and its detail with the
// actions the person can take (approve it, open its worker or Run, retry it, cancel it). Right-click
// on a box lists the same actions as the detail.

const EASE = 'transition-colors duration-(--duration-fast) ease-out-quint'
/** The actions the detail shows as buttons; the rest (copying) wait in its "⋯" menu. */
const DETAIL_BUTTONS = ['approve', 'decline', 'worker', 'run', 'retry', 'cancel']

function nodeRing(node: GraphNodeView): string {
  if (node.state === 'failed' || node.state === 'blocked') {
    return 'ring-destructive/60'
  }
  if (node.state === 'waiting_person' || node.stuckSeconds) {
    return 'ring-status-warning'
  }
  return node.critical ? 'ring-foreground/35' : 'ring-foreground/8'
}

/** What a node is called: its label when it has one, else its id. */
export function graphNodeTitle(node: Pick<GraphNodeView, 'id' | 'label'>): string {
  return node.label?.trim() || node.id
}

function stateTone(node: GraphNodeView): string | undefined {
  if (node.state === 'failed' || node.state === 'blocked') {
    return 'text-destructive'
  }
  return node.state === 'waiting_person' ? 'text-status-warning' : undefined
}

export function GraphNodeBox({
  node,
  selected,
  tabStop,
  onSelect
}: {
  node: GraphNodeView
  selected: boolean
  /** The one box of the graph the Tab key reaches; arrows move between boxes. */
  tabStop: boolean
  onSelect: () => void
}): React.JSX.Element {
  const title = graphNodeTitle(node)
  const hover = [
    node.label ? `${node.label} (${node.id})` : node.id,
    graphNodeStateLabel(node.state),
    node.dependsOn.length
      ? translate('research.graph.after', 'after {{nodes}}', { nodes: node.dependsOn.join(', ') })
      : null
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <button
      type="button"
      data-graph-node={node.id}
      data-state={node.state}
      data-critical={node.critical ? '' : undefined}
      aria-pressed={selected}
      tabIndex={tabStop ? 0 : -1}
      title={hover}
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
        <span className={cn('min-w-0 truncate text-xs', !node.label && 'font-mono')}>{title}</span>
      </span>
      <span className="flex min-w-0 items-baseline gap-2 text-2xs text-muted-foreground">
        <span className={stateTone(node)}>{graphNodeStateLabel(node.state)}</span>
        {node.stuckSeconds ? (
          <span className="text-status-warning">
            {translate('research.graph.stuck', 'No progress for {{age}}', {
              age: graphAgeText(node.stuckSeconds)
            })}
          </span>
        ) : null}
        {node.attempts > 1 ? (
          <span className="font-mono tabular-nums">
            {translate('research.graph.attempts', '{{count}} tries', { count: node.attempts })}
          </span>
        ) : null}
        {/* Why on the second line: the name gets the first line's whole width, so "train-200" is not cut. */}
        <span className="ml-auto shrink-0">
          {graphNodeKindLabel(node.kind)}
          {node.human ? ` · ${translate('research.graph.person', 'person')}` : ''}
        </span>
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

/** A box with its right-click menu: what the detail offers, wherever the person clicks. */
export function GraphNodeCell({
  graph,
  node,
  scope,
  selected,
  tabStop,
  onSelect,
  onChanged
}: {
  graph: GraphView
  node: GraphNodeView
  scope: ResearchGraphScope
  selected: boolean
  tabStop: boolean
  onSelect: () => void
  onChanged: () => void
}): React.JSX.Element {
  const actions = graphNodeActions({
    graph,
    node,
    scope,
    experimentId: graphNodeExperimentId(scope, node),
    act: (work) =>
      void work().then(onChanged, (cause: unknown) =>
        toast.error(
          translate('research.graph.actionFailed', 'That did not work. {{reason}}', {
            reason: researchErrorText(cause)
          })
        )
      )
  })
  return (
    <RowContextMenu actions={actions}>
      <div className="contents">
        <GraphNodeBox node={node} selected={selected} tabStop={tabStop} onSelect={onSelect} />
      </div>
    </RowContextMenu>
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
  // Why subscribe: the Run's Experiment may appear later, and the answer is read from the store.
  useResearchRecords((state) => state.document)
  const experimentId = graphNodeExperimentId(scope, node)

  function act(work: () => Promise<GraphView>): void {
    setBusy(true)
    setError(null)
    void work()
      .then(onChanged, (cause: unknown) =>
        setError(
          translate('research.graph.actionFailed', 'That did not work. {{reason}}', {
            reason: researchErrorText(cause)
          })
        )
      )
      .finally(() => setBusy(false))
  }

  const actions = graphNodeActions({ graph, node, scope, experimentId, act })
  const buttons = actions.filter((action) => DETAIL_BUTTONS.includes(action.id))
  const title = graphNodeTitle(node)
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
        <span className="min-w-0 truncate font-mono text-[13px]" title={title}>
          {node.id}
        </span>
        <span className="text-xs text-muted-foreground">
          {graphNodeKindLabel(node.kind)} ·{' '}
          <span className={stateTone(node)}>{graphNodeStateLabel(node.state)}</span>
          {node.category && node.category !== DEFAULT_NODE_CATEGORY[node.kind]
            ? ` · ${node.category}`
            : ''}
        </span>
      </div>
      {node.label ? <p className="text-xs">{node.label}</p> : null}
      {node.prompt ? (
        <p
          className={cn(INSET_WELL, 'line-clamp-4 whitespace-pre-wrap px-3 py-2 text-xs')}
          title={node.prompt}
        >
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
        {node.startedAt ? (
          <>
            <dt className="text-muted-foreground">
              {translate('research.graph.started', 'Started')}
            </dt>
            <dd
              className="min-w-0 truncate tabular-nums"
              title={new Date(node.startedAt).toLocaleString()}
            >
              {researchRelativeTime(node.startedAt)}
              {node.settledAt
                ? ` · ${translate('research.graph.settled', 'ended {{ago}}', {
                    ago: researchRelativeTime(node.settledAt)
                  })}`
                : ''}
            </dd>
          </>
        ) : null}
        {node.writeScope.length ? (
          <>
            <dt className="text-muted-foreground">{translate('research.graph.scope', 'Writes')}</dt>
            <dd className="min-w-0 truncate font-mono text-2xs" title={node.writeScope.join(', ')}>
              {node.writeScope.join(', ')}
            </dd>
          </>
        ) : null}
        {node.run ? (
          <>
            <dt className="text-muted-foreground">{translate('research.graph.run', 'Run')}</dt>
            <dd className="min-w-0 truncate font-mono text-2xs" title={node.run}>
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
        {buttons.map((action) => (
          <Button
            key={action.id}
            size="xs"
            variant={
              action.id === 'approve' ? 'default' : action.id === 'retry' ? 'outline' : 'ghost'
            }
            disabled={busy}
            onClick={action.run}
          >
            {action.label}
          </Button>
        ))}
        <RowMoreMenu actions={actions} disabled={busy} />
      </div>
    </section>
  )
}
