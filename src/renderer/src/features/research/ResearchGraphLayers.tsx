import { useMemo, useRef, useState } from 'react'
import { Maximize, Minus, Plus, RotateCcw } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type {
  GraphNodeView,
  GraphView
} from '../../../../research-harness/research-graph-state.mjs'
import { GraphNodeCell, GraphNodeDetail } from './ResearchGraphNode'
import { ResearchGraphZoomControl } from './ResearchGraphZoomControl'
import { researchHostOfflineText } from './research-host-records'
import { useResearchPanelMenuItems } from './research-panel-host'
import { useGraphZoom } from './research-graph-zoom'
import {
  graphStateLabel,
  graphVerdictLabel,
  type ResearchGraphScope
} from './research-graph-client'

/** The box an arrow key moves to: left and right change layer, up and down stay in the layer. */
export function graphNodeNeighbour(
  layers: readonly (readonly string[])[],
  id: string,
  key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'
): string | null {
  const layer = layers.findIndex((ids) => ids.includes(id))
  if (layer === -1) {
    return null
  }
  const row = layers[layer].indexOf(id)
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    return layers[layer][row + (key === 'ArrowDown' ? 1 : -1)] ?? null
  }
  const next = layers[layer + (key === 'ArrowRight' ? 1 : -1)]
  return next ? (next[Math.min(row, next.length - 1)] ?? null) : null
}

export function GraphLayers({
  graph,
  scope,
  stale,
  onChanged
}: {
  graph: GraphView
  scope: ResearchGraphScope
  /** The host did not answer the last read; what shows is the last reading. */
  stale: boolean
  onChanged: () => void
}): React.JSX.Element {
  const byId = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = (selectedId && byId.get(selectedId)) || null
  const scroller = useRef<HTMLDivElement>(null)
  const { counts } = graph
  const layers = graph.topology.layers
  const { zoom, zoomIn, zoomOut, fit, reset } = useGraphZoom(scroller, layers.length)
  // Why one tab stop: a big graph would otherwise take dozens of Tabs to cross; arrows walk it.
  const firstId = layers[0]?.[0] ?? null
  const tabStopId = selectedId && byId.has(selectedId) ? selectedId : firstId

  useResearchPanelMenuItems([
    {
      id: 'zoom-in',
      label: translate('research.graph.zoomIn', 'Zoom in'),
      icon: Plus,
      onSelect: zoomIn
    },
    {
      id: 'zoom-out',
      label: translate('research.graph.zoomOut', 'Zoom out'),
      icon: Minus,
      onSelect: zoomOut
    },
    {
      id: 'fit',
      label: translate('research.graph.fit', 'Fit to view'),
      icon: Maximize,
      onSelect: fit
    },
    {
      id: 'actual-size',
      label: translate('research.graph.zoomResetTip', 'Actual size'),
      icon: RotateCcw,
      onSelect: reset
    }
  ])

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    if (event.metaKey || event.altKey || event.nativeEvent.isComposing) {
      return
    }
    const onNode =
      event.target instanceof HTMLElement ? event.target.closest('[data-graph-node]') : null
    if (
      onNode &&
      (event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown')
    ) {
      const next = graphNodeNeighbour(
        layers,
        onNode.getAttribute('data-graph-node') ?? '',
        event.key
      )
      if (next) {
        event.preventDefault()
        scroller.current
          ?.querySelector<HTMLElement>(`[data-graph-node="${CSS.escape(next)}"]`)
          ?.focus()
      }
      return
    }
    if (event.ctrlKey) {
      return
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      zoomIn()
    } else if (event.key === '-') {
      event.preventDefault()
      zoomOut()
    } else if (event.key === '0') {
      event.preventDefault()
      fit()
    } else if (event.key === '1') {
      event.preventDefault()
      reset()
    }
  }

  // Dragging the empty canvas pans it, as the trackpad does; a node box keeps its own click.
  function onPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
    const element = scroller.current
    if (
      event.button !== 0 ||
      !element ||
      (event.target instanceof Element && event.target.closest('button'))
    ) {
      return
    }
    const start = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop
    }
    element.setPointerCapture?.(event.pointerId)
    element.dataset.panning = ''
    const move = (moved: PointerEvent): void => {
      element.scrollLeft = start.left - (moved.clientX - start.x)
      element.scrollTop = start.top - (moved.clientY - start.y)
    }
    const end = (): void => {
      delete element.dataset.panning
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerup', end)
      element.removeEventListener('pointercancel', end)
    }
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', end)
    element.addEventListener('pointercancel', end)
  }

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
          <span
            className="min-w-0 truncate font-mono text-2xs text-muted-foreground"
            title={graph.topology.criticalPath.join(' → ')}
          >
            {translate('research.graph.criticalPath', 'Critical path')}{' '}
            {graph.topology.criticalPath.join(' → ')}
          </span>
        ) : null}
        {stale ? (
          <span role="status" className="text-muted-foreground">
            {translate('research.graph.stale', '{{problem}}. Showing the last reading.', {
              problem: researchHostOfflineText()
            })}
          </span>
        ) : null}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scroller}
          data-research-graph-canvas=""
          className="scrollbar-sleek min-h-0 flex-1 cursor-grab overflow-auto data-[panning]:cursor-grabbing data-[panning]:select-none"
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
        >
          <ol
            aria-label={translate('research.graph.layers', 'Layers')}
            // Why zoom: the layout scales with it, so the scroll area follows the zoomed size.
            style={{ zoom }}
            className="flex w-max items-start gap-3 px-4 pb-4"
          >
            {layers.map((ids, index) => (
              <li key={ids.join(',')} className="flex w-44 shrink-0 flex-col gap-2">
                <p className="px-1 text-2xs text-muted-foreground">
                  {translate('research.graph.layer', 'Layer {{n}}', { n: index + 1 })}
                </p>
                {ids.map((id) => {
                  const node: GraphNodeView | undefined = byId.get(id)
                  return node ? (
                    <GraphNodeCell
                      key={id}
                      graph={graph}
                      node={node}
                      scope={scope}
                      selected={selectedId === id}
                      tabStop={tabStopId === id}
                      onSelect={() => setSelectedId(selectedId === id ? null : id)}
                      onChanged={onChanged}
                    />
                  ) : null
                })}
              </li>
            ))}
          </ol>
        </div>
        <ResearchGraphZoomControl
          zoom={zoom}
          onZoomIn={zoomIn}
          onZoomOut={zoomOut}
          onFit={fit}
          onReset={reset}
        />
      </div>
      {selected ? (
        <GraphNodeDetail graph={graph} node={selected} scope={scope} onChanged={onChanged} />
      ) : null}
    </div>
  )
}
