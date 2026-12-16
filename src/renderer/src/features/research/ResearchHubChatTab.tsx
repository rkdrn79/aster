import { useRef, useState } from 'react'
import { MessageSquareText, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { preventMiddleButtonDefault } from '@/components/tab-bar/middle-button-default-guard'
import { translate } from '@/i18n/i18n'
import { AgentIcon } from '@/lib/agent-catalog'
import { cn } from '@/lib/utils'
import { researchChatAgent } from './research-chat-agent'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import {
  RESEARCH_HUB_CHAT_TAB_DOT,
  researchHubChatTabStateLabel,
  useResearchHubChatTabState
} from './research-hub-chat-tab-state'

/** The chat column the tabs control. */
export const RESEARCH_HUB_CHAT_PANEL_ID = 'research-hub-chat-panel'

/** A tab's DOM id: the chat panel names the shown tab with it. */
export function researchHubChatTabDomId(sessionId: string): string {
  return `research-hub-chat-tab-${sessionId}`
}

export type ResearchHubChatTabDrop = 'before' | 'after' | null

type Props = {
  tab: ResearchChatSessionTab
  title: string
  /** The agent's name, and with the shown chat the model it runs: the old header chip. */
  detail: string | null
  active: boolean
  /** The tablist's one stop for Tab: the shown tab, else the first. */
  tabStop: boolean
  /** In a narrow header the one tab left takes the room the others had. */
  fill?: boolean
  renaming: boolean
  drop: ResearchHubChatTabDrop
  dragging: boolean
  onShow: () => void
  onClose: () => void
  onRenamingChange: (renaming: boolean) => void
  onRename: (title: string) => void
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void
  onDragStart: (event: React.DragEvent<HTMLDivElement>) => void
  onDragOver: (event: React.DragEvent<HTMLDivElement>) => void
  onDrop: (event: React.DragEvent<HTMLDivElement>) => void
  onDragEnd: () => void
  /** The tab's right-click menu: the chat's own ⋯ rows plus closing tabs. */
  renderMenu?: () => React.ReactNode
}

/**
 * One open chat in the hub's header: the agent's mark, the title, a dot while the chat works,
 * needs the person or failed, and a close that only hides the tab.
 */
export function ResearchHubChatTab({
  tab,
  title,
  detail,
  active,
  tabStop,
  fill = false,
  renaming,
  drop,
  dragging,
  onShow,
  onClose,
  onRenamingChange,
  onRename,
  onKeyDown,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  renderMenu
}: Props): React.JSX.Element {
  const state = useResearchHubChatTabState({ id: tab.id, label: title })
  const [menuPoint, setMenuPoint] = useState<{ x: number; y: number } | null>(null)
  const agent = researchChatAgent(tab)
  const stateLabel = state ? researchHubChatTabStateLabel(state) : null
  const closeLabel = translate('research.hub.tabs.close', 'Close {{chat}}', { chat: title })
  return (
    <div
      data-research-hub-chat-tab={tab.entityId}
      data-active={active ? 'true' : undefined}
      data-state={state ?? undefined}
      className={cn(
        'group/hub-tab relative flex h-7 min-w-28 items-center rounded-md transition-[background-color,color,opacity] duration-(--duration-fast) ease-out-quint',
        // Why the shown tab keeps its width: its close and state dot would leave the title no room.
        fill ? 'w-auto max-w-60 min-w-0 shrink' : active ? 'w-40 shrink-0' : 'w-40 shrink',
        active
          ? 'bg-accent text-foreground'
          : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
        dragging && 'opacity-50'
      )}
      draggable={!renaming}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      // Why: the middle button would start autoscroll; the tab closes on its click instead.
      onMouseDown={(event) => {
        if (event.button === 1) {
          event.preventDefault()
        }
      }}
      onMouseUp={preventMiddleButtonDefault}
      onAuxClick={(event) => {
        if (event.button === 1 && !renaming) {
          event.preventDefault()
          onClose()
        }
      }}
      onContextMenu={(event) => {
        // Why the target check: React bubbles the open menu's own events out of its portal.
        if (
          !renderMenu ||
          renaming ||
          !(event.target instanceof Node) ||
          !event.currentTarget.contains(event.target)
        ) {
          return
        }
        event.preventDefault()
        const bounds = event.currentTarget.getBoundingClientRect()
        // A Menu key arrives with no pointer position: open under the tab's start.
        setMenuPoint(
          event.clientX === 0 && event.clientY === 0
            ? { x: 8, y: bounds.height }
            : { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
        )
      }}
    >
      {renderMenu ? (
        <DropdownMenu
          modal={false}
          open={menuPoint !== null}
          onOpenChange={(open) => {
            if (!open) {
              setMenuPoint(null)
            }
          }}
        >
          <DropdownMenuTrigger asChild>
            <span
              aria-hidden
              className="pointer-events-none absolute size-px opacity-0"
              style={menuPoint ? { left: menuPoint.x, top: menuPoint.y } : undefined}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-w-64">
            {menuPoint ? renderMenu() : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {drop ? (
        <span
          aria-hidden
          data-research-hub-chat-tab-drop={drop}
          className={cn(
            'pointer-events-none absolute inset-y-1 w-0.5 rounded-full bg-ring',
            drop === 'before' ? '-left-[3px]' : '-right-[3px]'
          )}
        />
      ) : null}
      {renaming ? (
        <ResearchHubChatTitleField
          title={title}
          label={translate('research.hub.renameChat', 'Rename chat')}
          className="h-6 w-full min-w-0"
          onDone={(next) => {
            onRenamingChange(false)
            if (next !== null) {
              onRename(next)
            }
          }}
        />
      ) : (
        <button
          type="button"
          role="tab"
          id={researchHubChatTabDomId(tab.entityId)}
          aria-selected={active}
          aria-controls={active ? RESEARCH_HUB_CHAT_PANEL_ID : undefined}
          aria-label={[title, detail, stateLabel].filter(Boolean).join(', ')}
          tabIndex={tabStop ? 0 : -1}
          title={[title, detail, stateLabel].filter(Boolean).join(' · ')}
          className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md pr-1 pl-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onShow}
          onDoubleClick={() => onRenamingChange(true)}
          onKeyDown={onKeyDown}
        >
          {agent ? (
            <span
              aria-hidden
              data-research-chat-agent={agent}
              className={cn(
                'flex size-4 shrink-0 items-center justify-center',
                !active && 'opacity-80'
              )}
            >
              <AgentIcon agent={agent} size={14} />
            </span>
          ) : (
            <MessageSquareText aria-hidden className="size-4 shrink-0" />
          )}
          <span className="min-w-0 flex-1 truncate">{title}</span>
          {state ? (
            <span
              aria-hidden
              data-research-hub-chat-tab-dot={state}
              className={cn('size-1.5 shrink-0 rounded-full', RESEARCH_HUB_CHAT_TAB_DOT[state])}
            />
          ) : null}
        </button>
      )}
      <button
        type="button"
        // Why out of the tab order: Delete closes the focused tab, and ⌘W the shown one.
        tabIndex={-1}
        aria-label={closeLabel}
        title={translate(
          'research.hub.tabs.closeHint',
          'Close tab. The chat stays in the sidebar.'
        )}
        className={cn(
          // Why size-6: 24px is the desktop minimum for a pointer target.
          'mr-0.5 size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors duration-(--duration-fast) ease-out-quint hover:bg-foreground/8 hover:text-foreground',
          // Why out of the layout, not just invisible: a narrow tab gives its title that room.
          // In a narrow header the one tab keeps its room for the title; ⌘W and the menu still close it.
          (active && !fill) || renaming
            ? 'flex'
            : 'hidden group-focus-within/hub-tab:flex group-hover/hub-tab:flex'
        )}
        onClick={(event) => {
          event.stopPropagation()
          onClose()
        }}
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </div>
  )
}

/** The title as a field: Enter or leaving it saves, Esc keeps the old title. */
export function ResearchHubChatTitleField({
  title,
  label,
  className,
  onDone
}: {
  title: string
  label: string
  className?: string
  onDone: (title: string | null) => void
}): React.JSX.Element {
  const [value, setValue] = useState(title)
  const settled = useRef(false)
  function finish(next: string | null): void {
    if (settled.current) {
      return
    }
    settled.current = true
    const trimmed = next?.trim() ?? ''
    onDone(next === null || trimmed === '' || trimmed === title ? null : trimmed)
  }
  return (
    <Input
      autoFocus
      density="compact"
      value={value}
      maxLength={120}
      aria-label={label}
      className={className}
      onChange={(event) => setValue(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          finish(value)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          finish(null)
        }
      }}
    />
  )
}
