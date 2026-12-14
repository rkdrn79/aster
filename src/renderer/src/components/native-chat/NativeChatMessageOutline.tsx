// The long-chat outline: the rail drawn as a column of headings, one per user
// message, for surfaces wide enough to keep it beside the transcript. A click
// jumps to the message, as a tick does; the current one follows the scroll.

import { memo, useEffect, useRef } from 'react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { NativeChatRailItem } from './native-chat-message-rail-items'
import type { NativeChatMessageRailState } from './use-native-chat-message-rail'
import { nativeChatOutlineHeading } from './native-chat-outline-heading'

function outlineLabel(item: NativeChatRailItem): string {
  const heading = nativeChatOutlineHeading(item.text)
  if (heading.length > 0) {
    return heading
  }
  return item.hasImages
    ? translate('components.native-chat.railImageMessage', 'Image attachment')
    : translate('components.native-chat.railEmptyMessage', 'Message')
}

export const NativeChatMessageOutline = memo(function NativeChatMessageOutline({
  rail,
  onSelect,
  pendingId = null
}: {
  rail: NativeChatMessageRailState
  onSelect: (item: NativeChatRailItem) => void
  pendingId?: string | null
}): React.JSX.Element | null {
  const listRef = useRef<HTMLOListElement>(null)
  const { items, activeId } = rail

  // Keeps the current heading in view as the transcript scrolls past many prompts.
  useEffect(() => {
    if (activeId === null) {
      return
    }
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-outline-id="${CSS.escape(activeId)}"]`
    )
    row?.scrollIntoView?.({ block: 'nearest' })
  }, [activeId])

  if (!rail.visible) {
    return null
  }
  return (
    <nav
      data-native-chat-outline
      aria-label={translate('components.native-chat.outlineLabel', 'Outline')}
      className="absolute top-4 right-3 bottom-4 z-10 flex w-52 flex-col"
    >
      <p className="shrink-0 px-2 pb-2 text-2xs font-medium text-chat-foreground-faint">
        {translate('components.native-chat.outlineTitle', 'Outline')}
      </p>
      <ol ref={listRef} className="scrollbar-sleek min-h-0 flex-1 space-y-0.5 overflow-y-auto">
        {items.map((item) => {
          const current = item.id === activeId
          const label = outlineLabel(item)
          return (
            <li key={item.id}>
              <button
                type="button"
                data-outline-id={item.id}
                data-current={current ? 'true' : undefined}
                aria-current={current ? 'true' : undefined}
                aria-busy={item.id === pendingId ? true : undefined}
                title={label}
                onClick={() => onSelect(item)}
                className={cn(
                  'flex min-h-7 w-full items-center rounded-md px-2 py-1 text-left text-xs transition-colors duration-(--duration-fast) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  current ? 'bg-accent text-chat-foreground' : 'text-chat-foreground-faint'
                )}
              >
                <span className="min-w-0 truncate">{label}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
})
