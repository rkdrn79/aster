import { GripVertical } from 'lucide-react'
import { RESEARCH_CONVERSATION_DRAG_TYPE } from './research-conversation-drag'

/** The pane header's handle that drags the bound chat onto a record to link it. */
export function ResearchChatDragGrip({
  tabId,
  workspaceId,
  hostId,
  title
}: {
  tabId: string
  workspaceId: string
  hostId: string
  title: string
}): React.JSX.Element {
  return (
    <span
      draggable
      title={title}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'link'
        event.dataTransfer.setData(
          RESEARCH_CONVERSATION_DRAG_TYPE,
          JSON.stringify({ tabId, workspaceId, hostId })
        )
      }}
    >
      <GripVertical className="size-4 cursor-grab text-muted-foreground" aria-hidden />
    </span>
  )
}
