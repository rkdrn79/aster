import { Check, ChevronsUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import {
  RESEARCH_HUB_CHAT_TAB_DOT,
  researchHubChatTabStateLabel,
  useResearchHubChatTabState
} from './research-hub-chat-tab-state'

/** A tab the "more" menu lists: a chat or a terminal, with its mark and title. */
export type ResearchHubStripItem = {
  entryId: string
  statusTabId: string
  title: string
  icon: React.ReactNode
}

function MoreRow({
  item,
  shown,
  onShow
}: {
  item: ResearchHubStripItem
  shown: boolean
  onShow: () => void
}): React.JSX.Element {
  const { title } = item
  const state = useResearchHubChatTabState({ id: item.statusTabId, label: title })
  return (
    <DropdownMenuItem onSelect={onShow} data-research-hub-chat-more-item={item.entryId}>
      <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
        {item.icon}
      </span>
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

/** "N more": every open tab in strip order, for the tabs scrolled or squeezed out of view. */
export function ResearchHubChatTabsMore({
  count,
  items,
  shownEntryId,
  compact = false,
  onShow
}: {
  count: number
  items: readonly ResearchHubStripItem[]
  shownEntryId: string | undefined
  /** A narrow header: a switcher mark beside the one tab, so the title keeps the room. */
  compact?: boolean
  onShow: (entryId: string) => void
}): React.JSX.Element {
  const label = translate('research.hub.tabs.moreLabel', 'All open tabs ({{count}} more)', {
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
        <DropdownMenuLabel>{translate('research.hub.tabs.label', 'Open tabs')}</DropdownMenuLabel>
        {items.map((item) => (
          <MoreRow
            key={item.entryId}
            item={item}
            shown={item.entryId === shownEntryId}
            onShow={() => onShow(item.entryId)}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
