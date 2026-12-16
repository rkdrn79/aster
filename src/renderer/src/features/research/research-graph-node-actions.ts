import { Ban, Bot, Check, Clipboard, FileText, FlaskConical, RotateCcw, X } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type {
  GraphNodeView,
  GraphView
} from '../../../../research-harness/research-graph-state.mjs'
import {
  cancelResearchGraphNode,
  decideResearchGraphNode,
  retryResearchGraphNode,
  type ResearchGraphScope
} from './research-graph-client'
import { bindResearchHubChat } from './research-hub-chat'
import { openResearchView } from './research-navigation'
import { openResearchPanel } from './research-panel-dock-store'
import { exitResearchPanelFocus } from './research-panel-focus'
import { useResearchRecords } from './research-records-store'
import { harnessExperimentSlug } from './use-research-harness-experiment'
import type { RowAction } from './ResearchRowActionMenus'
import { copyTextWithToast } from './research-save-to-computer'

export const GRAPH_NODE_RETRYABLE: ReadonlySet<string> = new Set(['failed', 'blocked', 'cancelled'])
export const GRAPH_NODE_CANCELLABLE: ReadonlySet<string> = new Set([
  'pending',
  'ready',
  'running',
  'waiting_person'
])

/** The Experiment a node's Run belongs to in this project, read now (a menu opens on demand). */
export function graphNodeExperimentId(
  scope: ResearchGraphScope,
  node: Pick<GraphNodeView, 'run'>
): string | null {
  const slug = node.run?.split('/')[0]
  if (!slug) {
    return null
  }
  const experiments = useResearchRecords.getState().document?.experiments
  return (
    experiments?.find(
      (entry) =>
        entry.workspaceId === scope.workspaceId &&
        entry.hostId === scope.hostId &&
        harnessExperimentSlug(entry) === slug
    )?.id ?? null
  )
}

/** The node as plain text for a message: its id, kind, state and what it was asked to do. */
export function graphNodeText(node: Pick<GraphNodeView, 'id' | 'label' | 'prompt'>): string {
  return node.prompt ? `${node.id}\n\n${node.prompt}` : node.id
}

/**
 * What a person can do with one node, in one list for its detail's buttons, its right-click menu
 * and the like. `act` runs a host call (approve, retry, cancel) and owns its busy and error state.
 */
export function graphNodeActions({
  graph,
  node,
  scope,
  experimentId,
  act
}: {
  graph: GraphView
  node: GraphNodeView
  scope: ResearchGraphScope
  /** The node's Run's Experiment, when this project lists it. */
  experimentId: string | null
  act: (work: () => Promise<GraphView>) => void
}): RowAction[] {
  const target = { graph: graph.id, node: node.id }
  const actions: RowAction[] = []
  if (node.state === 'waiting_person') {
    actions.push(
      {
        id: 'approve',
        label: translate('research.graph.approve', 'Approve'),
        icon: Check,
        run: () =>
          act(() => decideResearchGraphNode(scope, { ...target, decision: 'approved', note: null }))
      },
      {
        id: 'decline',
        label: translate('research.graph.decline', 'Decline'),
        icon: X,
        run: () =>
          act(() => decideResearchGraphNode(scope, { ...target, decision: 'rejected', note: null }))
      }
    )
  }
  const workerSessionId = node.workerSessionId
  if (workerSessionId) {
    actions.push({
      id: 'worker',
      label: translate('research.graph.openWorker', 'Open worker'),
      icon: Bot,
      separatorBefore: actions.length > 0,
      run: () => {
        // Why leave focus first: a focused panel hides the chat the worker opens in.
        exitResearchPanelFocus()
        bindResearchHubChat(scope, workerSessionId)
        openResearchView('research-hub')
      }
    })
  }
  if (node.run && experimentId) {
    actions.push({
      id: 'run',
      label: translate('research.graph.openRun', 'Open Run'),
      icon: FlaskConical,
      run: () => {
        exitResearchPanelFocus()
        openResearchPanel({ kind: 'runs', target: experimentId })
      }
    })
  }
  if (GRAPH_NODE_RETRYABLE.has(node.state)) {
    actions.push({
      id: 'retry',
      label: translate('research.graph.retry', 'Retry'),
      icon: RotateCcw,
      separatorBefore: actions.length > 0,
      run: () => act(() => retryResearchGraphNode(scope, target))
    })
  }
  if (GRAPH_NODE_CANCELLABLE.has(node.state)) {
    actions.push({
      id: 'cancel',
      label: translate('research.graph.cancel', 'Cancel'),
      icon: Ban,
      separatorBefore: actions.length > 0,
      run: () => act(() => cancelResearchGraphNode(scope, target))
    })
  }
  actions.push({
    id: 'copy-id',
    label: translate('research.graph.copyId', 'Copy node id'),
    icon: Clipboard,
    separatorBefore: true,
    run: () => void copyTextWithToast(node.id)
  })
  if (node.prompt) {
    actions.push({
      id: 'copy-prompt',
      label: translate('research.graph.copyPrompt', 'Copy prompt'),
      icon: FileText,
      run: () => void copyTextWithToast(node.prompt)
    })
  }
  return actions
}
