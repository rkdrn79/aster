import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { X, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { useOptionalShortcutLabel } from '@/hooks/useShortcutLabel'
import { translate } from '@/i18n/i18n'
import { DropdownMenuItem, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import { RESEARCH_CONVERSATION_DRAG_TYPE } from './research-conversation-drag'
import {
  followResearchHubChatTabsFromOtherWindows,
  moveResearchHubChatTab
} from './research-hub-chat-tabs'
import { cycleResearchHubChatTab } from './research-hub-chat-tabs-model'
import { researchHubTerminalEntry } from './research-hub-open-chats'
import type { ResearchHubScope } from './research-hub-scope'
import {
  ResearchHubStripContext,
  researchHubCloseHint,
  researchHubStripEntries,
  researchHubStripEntryDetail,
  useResearchHubTerminalLabels,
  type ResearchHubStripProps
} from './research-hub-strip-items'
import {
  openResearchHubTerminal,
  useResearchHubShownTerminalId
} from './research-hub-terminal-tabs'
import {
  RESEARCH_HUB_CHAT_PANEL_ID,
  ResearchHubChatTab,
  researchHubChatTabDomId,
  type ResearchHubChatTabDrop
} from './ResearchHubChatTab'
import { ResearchHubChatTabsMore } from './ResearchHubChatTabsMore'
import { ResearchHubNewMenu, type ResearchHubNewMenuHandle } from './ResearchHubNewMenu'
import { useResearchHubChatTabKeys } from './use-research-hub-chat-tab-keys'
import { researchHubTabStripMask, useResearchHubTabStrip } from './use-research-hub-chat-tab-strip'
import { useResearchHubStripActions } from './use-research-hub-strip-actions'
import { closeEmptyResearchWindow } from './research-window-surface'

const HUB_TAB_DRAG_TYPE = 'application/x-aster-hub-chat-tab'

type Props = {
  scope: ResearchHubScope
  /** Every chat of the workspace; a tab whose chat is gone drops out. */
  sessions: readonly ResearchChatSessionTab[]
  /**
   * The strip as drawn (see researchHubEffectiveStrip), the chats the sidebar lists (closing one
   * closes it on its host) and whether the project was settled with 1.4.2. The hub page provides
   * them through ResearchHubStripContext.
   */
  hub?: ResearchHubStripProps
  shownSessionId: string | undefined
  /** The model the shown chat reports, for its tab's tooltip. */
  modelLabel: string | null
  /** Models chats reported while shown here, so their tabs keep naming them. */
  knownModels?: Readonly<Record<string, string>>
  renamingId: string | null
  launching: boolean
  onRenamingChange: (sessionId: string | null) => void
  onRename: (tab: ResearchChatSessionTab, title: string) => void
  onShow: (sessionId: string | null) => void
  onLaunch: (agent: TuiAgent) => void
  /** The chat's own ⋯ rows for a tab's right-click menu (rename, branch, export, link, delete). */
  tabMenuItems?: (tab: ResearchChatSessionTab) => React.ReactNode
}

/** Focuses a tab now when it is drawn, else once it is (a tab just opened). */
function focusTab(entryId: string): void {
  const id = researchHubChatTabDomId(entryId)
  const drawn = document.getElementById(id)
  if (drawn) {
    drawn.focus()
    return
  }
  requestAnimationFrame(() => document.getElementById(id)?.focus())
}

/** After a switch the new chat's composer takes the keyboard, once it has mounted. */
function focusComposerSoon(tries = 12): void {
  requestAnimationFrame(() => {
    const editor = document.querySelector<HTMLElement>(
      `#${RESEARCH_HUB_CHAT_PANEL_ID} [data-native-chat-root="true"] [contenteditable="true"], #${RESEARCH_HUB_CHAT_PANEL_ID} [data-native-chat-root="true"] textarea`
    )
    if (editor) {
      editor.focus()
    } else if (tries > 0) {
      focusComposerSoon(tries - 1)
    }
  })
}

function chatHasFocus(): boolean {
  return (
    document.activeElement === document.body ||
    (document.getElementById(RESEARCH_HUB_CHAT_PANEL_ID)?.contains(document.activeElement) ?? false)
  )
}

/**
 * The open chats and terminals as tabs in the hub's one header row, then "+". The strip and the
 * sidebar show the same open chats: closing a chat's tab closes the chat, which then waits under
 * Closed in the sidebar. Tabs shrink to a floor, then scroll with faded edges and a quiet "N more"
 * menu; a narrow header shows the shown tab alone.
 */
export function ResearchHubChatTabs({
  scope,
  sessions,
  hub,
  shownSessionId,
  modelLabel,
  knownModels,
  renamingId,
  launching,
  onRenamingChange,
  onRename,
  onShow,
  onLaunch,
  tabMenuItems
}: Props): React.JSX.Element {
  useTranslation()
  const fromPage = useContext(ResearchHubStripContext)
  const { strip, listed, reconciled } = hub ?? fromPage
  useEffect(() => followResearchHubChatTabsFromOtherWindows(), [])
  const byId = useMemo(() => new Map(sessions.map((tab) => [tab.entityId, tab])), [sessions])
  const terminalLabels = useResearchHubTerminalLabels(scope.workspaceId)
  const entries = useMemo(
    () => researchHubStripEntries(strip, byId, terminalLabels),
    [byId, strip, terminalLabels]
  )
  const list = useMemo(() => entries.map((entry) => entry.entryId), [entries])
  const shownTerminal = useResearchHubShownTerminalId(scope)
  const terminalEntry = shownTerminal ? researchHubTerminalEntry(shownTerminal) : null
  const shown =
    (terminalEntry && list.includes(terminalEntry) ? terminalEntry : null) ??
    (shownSessionId && list.includes(shownSessionId) ? shownSessionId : null)
  const { rootRef, scrollerRef, layout } = useResearchHubTabStrip(
    list.join('\n'),
    shown ?? undefined
  )
  const [drag, setDrag] = useState<{ id: string; slot: number | null } | null>(null)
  const newMenu = useRef<ResearchHubNewMenuHandle>(null)
  const closeShortcut = useOptionalShortcutLabel('tab.close')
  const actions = useResearchHubStripActions({
    scope,
    strip: list,
    shown,
    byId,
    listed,
    reconciled,
    onShowChat: onShow
  })

  function close(entryId: string): void {
    const tabHadFocus = rootRef.current?.contains(document.activeElement) ?? false
    const at = list.indexOf(entryId)
    const next = list[at + 1] ?? list[at - 1]
    actions.close(entryId)
    if (tabHadFocus && next && entryId === shown) {
      focusTab(next)
    }
  }

  useResearchHubChatTabKeys(true, (command) => {
    if (command.kind === 'new') {
      newMenu.current?.startDefault()
      return
    }
    if (command.kind === 'close') {
      if (shown) {
        close(shown)
        focusComposerSoon()
      } else {
        closeEmptyResearchWindow()
      }
      return
    }
    if (command.kind === 'reopen') {
      const hadFocus = chatHasFocus()
      if (actions.reopenLast() && hadFocus) {
        focusComposerSoon()
      }
      return
    }
    const next = cycleResearchHubChatTab(list, shown, command.direction)
    if (!next || next === shown) {
      return
    }
    const tabHadFocus = rootRef.current?.contains(document.activeElement) ?? false
    const hadFocus = chatHasFocus()
    actions.show(next)
    if (tabHadFocus) {
      focusTab(next)
    } else if (hadFocus) {
      focusComposerSoon()
    }
  })

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, entryId: string): void {
    const index = list.indexOf(entryId)
    const last = list.length - 1
    const target =
      event.key === 'ArrowRight'
        ? list[index === last ? 0 : index + 1]
        : event.key === 'ArrowLeft'
          ? list[index === 0 ? last : index - 1]
          : event.key === 'Home'
            ? list[0]
            : event.key === 'End'
              ? list[last]
              : undefined
    if (target) {
      event.preventDefault()
      focusTab(target)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      close(entryId)
    } else if (event.key === 'F2' && byId.has(entryId)) {
      event.preventDefault()
      onRenamingChange(entryId)
    }
  }

  function dropOf(entryId: string): ResearchHubChatTabDrop {
    if (!drag || drag.slot === null) {
      return null
    }
    const from = list.indexOf(drag.id)
    // Why: a drop on either side of the dragged tab leaves it where it is, so no bar shows.
    if (drag.slot === from || drag.slot === from + 1) {
      return null
    }
    const index = list.indexOf(entryId)
    if (drag.slot === index) {
      return 'before'
    }
    return drag.slot === list.length && index === list.length - 1 ? 'after' : null
  }

  function onDrop(event: React.DragEvent): void {
    if (!drag || !event.dataTransfer.types.includes(HUB_TAB_DRAG_TYPE)) {
      return
    }
    event.preventDefault()
    if (drag.slot !== null) {
      moveResearchHubChatTab(scope, drag.id, drag.slot, list)
    }
    setDrag(null)
  }

  const visible = layout.compact
    ? entries.filter((entry) => entry.entryId === (shown ?? list[0]))
    : entries
  const tabStop = shown ?? list[0]
  const mask = researchHubTabStripMask(layout)
  const moreCount = layout.compact ? list.length - visible.length : layout.hidden
  return (
    <div
      ref={rootRef}
      data-research-hub-chat-tabs=""
      data-compact={layout.compact ? 'true' : undefined}
      className="flex min-w-0 flex-1 items-center gap-1"
    >
      {list.length > 0 ? (
        <div
          ref={scrollerRef}
          role="tablist"
          aria-label={translate('research.hub.tabs.label', 'Open tabs')}
          aria-orientation="horizontal"
          className="scrollbar-none relative flex min-w-0 flex-[0_1_auto] items-center gap-1 overflow-x-auto"
          style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
          onWheel={(event) => {
            // Why: a plain wheel scrolls the strip sideways, as a mouse has no sideways wheel.
            if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
              event.currentTarget.scrollLeft += event.deltaY
            }
          }}
          onDragOver={(event) => {
            if (drag && event.target === event.currentTarget) {
              event.preventDefault()
              setDrag({ ...drag, slot: list.length })
            }
          }}
          onDrop={onDrop}
        >
          {visible.map((entry) => {
            const { entryId } = entry
            const active = entryId === shown
            const chat = entry.kind === 'chat' ? entry.tab : null
            const model = chat
              ? ((active ? modelLabel : null) ?? knownModels?.[entryId] ?? null)
              : null
            return (
              <ResearchHubChatTab
                key={entryId}
                entryId={entryId}
                statusTabId={entry.statusTabId}
                icon={entry.icon}
                title={entry.title}
                detail={researchHubStripEntryDetail(entry, model)}
                active={active}
                tabStop={entryId === tabStop}
                fill={layout.compact}
                renaming={chat !== null && renamingId === entryId}
                closeHint={researchHubCloseHint(entry, listed.has(entryId))}
                drop={dropOf(entryId)}
                dragging={drag?.id === entryId}
                onShow={() => actions.show(entryId)}
                onClose={() => close(entryId)}
                onRenamingChange={(next) => {
                  if (chat) {
                    onRenamingChange(next ? entryId : null)
                  }
                }}
                onRename={(next) => {
                  if (chat) {
                    onRename(chat, next)
                  }
                }}
                onKeyDown={(event) => onTabKeyDown(event, entryId)}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'linkMove'
                  event.dataTransfer.setData(HUB_TAB_DRAG_TYPE, entryId)
                  if (chat) {
                    // Why: dropped on an Experiment, the tab links its chat, as the old grip did.
                    event.dataTransfer.setData(
                      RESEARCH_CONVERSATION_DRAG_TYPE,
                      JSON.stringify({ tabId: chat.id, ...scope })
                    )
                  }
                  setDrag({ id: entryId, slot: null })
                }}
                onDragOver={(event) => {
                  if (!drag || !event.dataTransfer.types.includes(HUB_TAB_DRAG_TYPE)) {
                    return
                  }
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  const rect = event.currentTarget.getBoundingClientRect()
                  const index = list.indexOf(entryId)
                  const slot = event.clientX > rect.left + rect.width / 2 ? index + 1 : index
                  if (slot !== drag.slot) {
                    setDrag({ ...drag, slot })
                  }
                }}
                onDrop={onDrop}
                onDragEnd={() => setDrag(null)}
                renderMenu={() => (
                  <>
                    <DropdownMenuItem onSelect={() => close(entryId)}>
                      <X aria-hidden />{' '}
                      {chat
                        ? translate('research.hub.tabs.closeChat', 'Close chat')
                        : translate('research.hub.tabs.closeTerminal', 'Close terminal')}
                      {closeShortcut && active ? (
                        <DropdownMenuShortcut>{closeShortcut}</DropdownMenuShortcut>
                      ) : null}
                    </DropdownMenuItem>
                    {chat ? (
                      <>
                        <DropdownMenuItem
                          disabled={
                            !entries.some((other) => other.kind === 'chat' && other !== entry)
                          }
                          onSelect={() => actions.closeOthers(entryId)}
                        >
                          <XCircle aria-hidden />{' '}
                          {translate('research.hub.tabs.closeOtherChats', 'Close other chats')}
                        </DropdownMenuItem>
                        {tabMenuItems?.(chat)}
                      </>
                    ) : null}
                  </>
                )}
              />
            )
          })}
        </div>
      ) : (
        <span className="min-w-0 truncate text-[13px] text-muted-foreground">
          {translate('research.hub.noChat', 'No chat yet')}
        </span>
      )}
      {moreCount > 0 ? (
        <ResearchHubChatTabsMore
          count={moreCount}
          items={entries}
          shownEntryId={shown ?? undefined}
          compact={layout.compact}
          onShow={actions.show}
        />
      ) : null}
      <ResearchHubNewMenu
        scope={scope}
        launching={launching}
        handleRef={newMenu}
        onLaunch={onLaunch}
        onTerminal={() => void openResearchHubTerminal(scope, shown)}
      />
    </div>
  )
}
