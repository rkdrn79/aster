import { Check, ChevronsUpDown, MessageSquareText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { AgentIcon } from '@/lib/agent-catalog'
import { cn } from '@/lib/utils'
import { researchChatAgent } from './research-chat-agent'
import { researchChatDisplayTitle } from './research-chat-label'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import {
  RESEARCH_HUB_CHAT_TAB_DOT,
  researchHubChatTabStateLabel,
  useResearchHubChatTabState
} from './research-hub-chat-tab-state'

function MoreRow({
  tab,
  shown,
  onShow
}: {
  tab: ResearchChatSessionTab
  shown: boolean
  onShow: () => void
}): React.JSX.Element {
  const title = researchChatDisplayTitle(tab)
  const state = useResearchHubChatTabState({ id: tab.id, label: title })
  const agent = researchChatAgent(tab)
  return (
    <DropdownMenuItem onSelect={onShow} data-research-hub-chat-more-item={tab.entityId}>
      {agent ? (
        <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
          <AgentIcon agent={agent} size={14} />
        </span>
      ) : (
        <MessageSquareText aria-hidden />
      )}
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {state ? (
        <span
          role="img"
          aria-label={researchHubChatTabStateLabel(state)}
          className={cn('size-1.5 shrink-0 rounded-full', RESEARCH_HUB_CHAT_TAB_DOT[state])}
        />
      ) : null}
      <Check aria-hidden className={cn('size-4', shown ? 'opacity-100' : 'opacity-0')} />
    </DropdownMenuItem>
  )
}

/** "N more": every open chat in strip order, for the tabs scrolled or squeezed out of view. */
export function ResearchHubChatTabsMore({
  count,
  tabs,
  shownSessionId,
  compact = false,
  onShow
}: {
  count: number
  tabs: readonly ResearchChatSessionTab[]
  shownSessionId: string | undefined
  /** A narrow header: a switcher mark beside the one tab, so the title keeps the room. */
  compact?: boolean
  onShow: (sessionId: string) => void
}): React.JSX.Element {
  const label = translate('research.hub.tabs.moreLabel', 'All open chats ({{count}} more)', {
    count
  })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size={compact ? 'icon-xs' : 'xs'}
          variant="quiet"
          data-research-hub-chat-more=""
          className="shrink-0"
          aria-label={label}
          title={compact ? label : undefined}
        >
          {compact ? (
            <ChevronsUpDown aria-hidden />
          ) : (
            translate('research.hub.tabs.more', '{{count}} more', { count })
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel>{translate('research.hub.tabs.label', 'Open chats')}</DropdownMenuLabel>
        {tabs.map((tab) => (
          <MoreRow
            key={tab.entityId}
            tab={tab}
            shown={tab.entityId === shownSessionId}
            onShow={() => onShow(tab.entityId)}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
