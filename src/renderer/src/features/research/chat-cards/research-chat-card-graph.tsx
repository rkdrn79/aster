import { useState } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SecuritySurface } from '@/components/ui/security-surface'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import {
  decideResearchGraphNode,
  GRAPH_NODE_DOT,
  graphStateLabel,
  graphVerdictLabel
} from '../research-graph-client'
import { openResearchPanel } from '../research-panel-dock-store'
import { INSET_WELL, RAISED_CARD } from '../research-surface-classes'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import type { ResearchChatCardProps } from './research-chat-card-types'

/**
 * A research graph this chat defined. Aster runs it; the card says where it stands, layer by
 * layer, and opens the Graph panel. Nothing here decides anything, so Dismiss only folds it.
 */
export function ResearchChatGraphCard({
  card,
  decided
}: ResearchChatCardProps<'graph'>): React.JSX.Element {
  const { graph } = card.data
  const byId = new Map(graph.nodes.map((node) => [node.id, node]))
  const { counts } = graph
  const ended = graph.state === 'done' || graph.state === 'stopped' || graph.state === 'cancelled'
  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.graph.label', 'Research graph')}
      at={card.at}
    >
      <div className={cn(RAISED_CARD, 'space-y-3 px-4 py-3')} data-graph-card={graph.id}>
        <div className="space-y-0.5">
          <p className="text-[13px] leading-snug">{graph.name}</p>
          <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
            <span>{graphStateLabel(graph.state)}</span>
            <span className="font-mono tabular-nums">
              {translate('research.graph.counts', '{{done}}/{{total}} done', {
                done: counts.done,
                total: counts.total
              })}
            </span>
            {counts.failed ? (
              <span className="text-destructive">
                {translate('research.chatCards.graph.failed', '{{count}} failed', {
                  count: counts.failed
                })}
              </span>
            ) : null}
            {ended ? <span>{graphVerdictLabel(graph.verdict)}</span> : null}
          </p>
        </div>
        <ol className={cn(INSET_WELL, 'space-y-1 px-3 py-2')}>
          {graph.topology.layers.map((ids, index) => (
            <li key={ids.join(',')} className="flex min-w-0 items-baseline gap-3 text-xs">
              <span className="w-4 shrink-0 font-mono tabular-nums text-muted-foreground">
                {index + 1}
              </span>
              <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5">
                {ids.map((id) => {
                  const node = byId.get(id)
                  return node ? (
                    <span
                      key={id}
                      className="flex items-center gap-1.5"
                      data-graph-node={id}
                      data-state={node.state}
                    >
                      <span
                        aria-hidden
                        className={cn('size-1.5 shrink-0 rounded-full', GRAPH_NODE_DOT[node.state])}
                      />
                      <span className={cn('font-mono', node.critical && 'font-medium')}>{id}</span>
                    </span>
                  ) : null
                })}
              </span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-end gap-1">
          <Button
            size="xs"
            variant="ghost"
            onClick={() =>
              decided(
                translate('research.chatCards.graph.receipt', 'Graph {{name}}: {{state}}', {
                  name: graph.name,
                  state: graphStateLabel(graph.state)
                })
              )
            }
          >
            {translate('research.chatCards.graph.dismiss', 'Dismiss')}
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => openResearchPanel({ kind: 'graph', target: graph.id })}
          >
            {translate('research.chatCards.graph.open', 'Open graph')}
          </Button>
        </div>
      </div>
    </ResearchChatCardFrame>
  )
}

/**
 * A human node of a graph: the person approves or declines it here, and the host records the
 * decision as theirs (`by: user`). Approving starts what waits on it at the host's next pass.
 */
export function ResearchChatGraphNodeCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'graph-node'>): React.JSX.Element {
  const { graph, node, next } = card.data
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decide(decision: 'approved' | 'rejected'): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await decideResearchGraphNode(
        { hostId: chat.hostId, workspaceId: chat.workspaceId },
        { graph: graph.id, node: node.id, decision, note: null }
      )
      decided(
        decision === 'approved'
          ? translate('research.chatCards.graphNode.approved', 'Approved {{node}} in “{{graph}}”', {
              node: node.id,
              graph: graph.name
            })
          : translate('research.chatCards.graphNode.declined', 'Declined {{node}} in “{{graph}}”', {
              node: node.id,
              graph: graph.name
            })
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.graphNode.label', 'Graph decision')}
      at={card.at}
    >
      <SecuritySurface>
        <div
          className={cn(RAISED_CARD, 'space-y-3 px-4 py-3')}
          data-graph-node-card={`${graph.id}/${node.id}`}
        >
          <div className="space-y-0.5">
            <p className="text-[13px] leading-snug">{node.prompt || node.id}</p>
            <p className="text-xs text-muted-foreground">
              {translate('research.chatCards.graphNode.where', '{{node}} in “{{graph}}”', {
                node: node.id,
                graph: graph.name
              })}
              {next.length
                ? ` · ${translate('research.chatCards.graphNode.next', 'then {{nodes}}', { nodes: next.join(', ') })}`
                : ''}
            </p>
          </div>
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-1" aria-busy={busy}>
            <Button
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => void decide('rejected')}
            >
              {translate('research.chatCards.graphNode.decline', 'Decline')}
            </Button>
            <Button size="xs" disabled={busy} onClick={() => void decide('approved')}>
              <Check aria-hidden />
              {translate('research.chatCards.graphNode.approve', 'Approve')}
            </Button>
          </div>
        </div>
      </SecuritySurface>
    </ResearchChatCardFrame>
  )
}
