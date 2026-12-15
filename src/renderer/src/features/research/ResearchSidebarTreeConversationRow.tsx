import { useState } from 'react'
import { conversationExperiment } from '../../../../shared/research/research-conversation-context'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { useAppStore } from '@/store'
import { ResearchConversationRow } from './ResearchConversationRow'
import { linkResearchConversation } from './research-conversation-link'
import { useResearchRecords } from './research-records-store'
import { researchProjectWorkspace } from './research-sidebar-open'
import type { ResearchTreeRow } from './research-sidebar-tree'
import { ResearchTreeItemShell, researchTreeRowLabel } from './ResearchSidebarTreeRow'
import { isContextMenuKey } from './ResearchTreeRowMenu'

/**
 * A chat of a project, with the same menu the chat list always had. An Experiment's bound chat
 * is the same row under its Experiment.
 */
export function ConversationTreeRow({
  row,
  current,
  tabStop,
  onFocusRow,
  onActivate
}: {
  row: Extract<ResearchTreeRow, { kind: 'conversation' | 'experiment-chat' }>
  current: boolean
  tabStop: boolean
  onFocusRow: (id: string) => void
  onActivate: (row: ResearchTreeRow) => void
}): React.JSX.Element {
  const { project, conversation } = row
  const activeWorkspaceId = useAppStore((state) => state.activeWorktreeId)
  // Why the tab's own workspace for an Experiment's chat: the Experiment may live in another.
  const workspaceId =
    row.kind === 'experiment-chat'
      ? conversation.tab.worktreeId
      : researchProjectWorkspace(project, activeWorkspaceId).id
  const hostId = useAppStore((state) => getResolvedExecutionHostIdForWorktree(state, workspaceId))
  const records = useResearchRecords((state) => state.document)
  const experiments =
    records?.experiments.filter(
      (entry) => entry.workspaceId === workspaceId && entry.hostId === hostId && !entry.archived
    ) ?? []
  const { tab } = conversation
  // Why: the row is the tree's tab stop, so its Menu key (or Shift+F10) opens the chat's menu.
  const [menuRequest, setMenuRequest] = useState(0)
  return (
    <ResearchTreeItemShell
      row={row}
      label={researchTreeRowLabel(row, undefined)}
      place={current ? 'current' : null}
      tabStop={tabStop}
      onFocusRow={onFocusRow}
      onActivate={onActivate}
      onKeyDown={(event) => {
        if (isContextMenuKey(event) && event.target === event.currentTarget) {
          event.preventDefault()
          setMenuRequest((count) => count + 1)
        }
      }}
      className="[&_button]:font-normal [&>div>button:first-child]:text-[13px]"
    >
      <ResearchConversationRow
        tab={tab}
        hostId={hostId}
        active={current}
        rowTabIndex={-1}
        menuRequest={menuRequest}
        contextLabel={conversation.contextLabel}
        linkedExperiment={
          records && hostId
            ? conversationExperiment(records, tab.id, workspaceId, hostId, tab.entityId)
            : null
        }
        experiments={experiments}
        onSelect={() => onActivate(row)}
        onLink={(experimentId) =>
          hostId
            ? void linkResearchConversation({ tabId: tab.id, workspaceId, hostId }, experimentId)
            : undefined
        }
      />
    </ResearchTreeItemShell>
  )
}
