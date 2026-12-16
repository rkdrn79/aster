import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, X, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { useOptionalShortcutLabel } from '@/hooks/useShortcutLabel'
import { translate } from '@/i18n/i18n'
import { DropdownMenuItem, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import { formatAgentTypeLabel } from '../../../../shared/agent-type-label'
import { ResearchAgentPicker } from './ResearchAgentPicker'
import { researchChatDisplayTitle } from './research-chat-label'
import type { ResearchChatSessionTab } from './research-chat-session-tabs'
import { RESEARCH_CONVERSATION_DRAG_TYPE } from './research-conversation-drag'
import {
  closeResearchHubChatTab,
  followResearchHubChatTabsFromOtherWindows,
  moveResearchHubChatTab,
  useResearchHubChatTabList
} from './research-hub-chat-tabs'
import {
  closeResearchHubChatTabIn,
  cycleResearchHubChatTab,
  liveResearchHubChatTabs
} from './research-hub-chat-tabs-model'
import type { ResearchHubScope } from './research-hub-scope'
import {
  RESEARCH_HUB_CHAT_PANEL_ID,
  ResearchHubChatTab,
  researchHubChatTabDomId,
  type ResearchHubChatTabDrop
} from './ResearchHubChatTab'
import { ResearchHubChatTabsMore } from './ResearchHubChatTabsMore'
import {
  announceClosedResearchHubChatTab,
  reopenLastClosedResearchHubChatTab
} from './research-hub-chat-tab-undo'
import { useResearchHubChatTabKeys } from './use-research-hub-chat-tab-keys'
import { researchHubTabStripMask, useResearchHubTabStrip } from './use-research-hub-chat-tab-strip'

const HUB_TAB_DRAG_TYPE = 'application/x-aster-hub-chat-tab'

type Props = {
  scope: ResearchHubScope
  /** Every chat of the workspace; a tab whose chat is gone drops out. */
  sessions: readonly ResearchChatSessionTab[]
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
function focusTab(sessionId: string): void {
  const id = researchHubChatTabDomId(sessionId)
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

/**
 * The open chats as tabs in the hub's one header row, then "+" for a new chat. Tabs shrink to a
 * floor, then scroll with faded edges and a quiet "N more" menu; a narrow header shows the shown
 * chat alone. Closing a tab hides it here; the chat stays in the sidebar.
 */
export function ResearchHubChatTabs({
  scope,
  sessions,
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
  useEffect(() => followResearchHubChatTabsFromOtherWindows(), [])
  const stored = useResearchHubChatTabList(scope)
  const byId = useMemo(() => new Map(sessions.map((tab) => [tab.entityId, tab])), [sessions])
  // Why the shown chat when nothing is stored: the hub showed it before tabs, and the page seeds it.
  const list = useMemo(
    () =>
      stored === undefined
        ? shownSessionId && byId.has(shownSessionId)
          ? [shownSessionId]
          : []
        : liveResearchHubChatTabs(stored, new Set(byId.keys())),
    [byId, shownSessionId, stored]
  )
  const shown = shownSessionId && list.includes(shownSessionId) ? shownSessionId : undefined
  const { rootRef, scrollerRef, layout } = useResearchHubTabStrip(list.join('\n'), shown)
  const [drag, setDrag] = useState<{ id: string; slot: number | null } | null>(null)
  const plusRef = useRef<HTMLButtonElement>(null)
  const newChatShortcut = useOptionalShortcutLabel('tab.newTerminal')
  const closeShortcut = useOptionalShortcutLabel('tab.close')

  function show(sessionId: string): void {
    if (sessionId !== shown) {
      onShow(sessionId)
    }
  }

  function close(sessionId: string): void {
    const next = closeResearchHubChatTabIn(list, sessionId, shown ?? null)
    const tabHadFocus = rootRef.current?.contains(document.activeElement) ?? false
    const closed = closeResearchHubChatTab(scope, sessionId, list)
    if (next.shown !== (shown ?? null)) {
      onShow(next.shown)
    }
    if (tabHadFocus && next.shown) {
      focusTab(next.shown)
    }
    const tab = byId.get(sessionId)
    if (closed && tab) {
      announceClosedResearchHubChatTab(
        scope,
        closed,
        researchChatDisplayTitle(tab),
        sessionId === shown,
        onShow
      )
    }
  }

  function closeOthers(sessionId: string): void {
    let live = list
    for (const other of list) {
      if (other !== sessionId) {
        closeResearchHubChatTab(scope, other, live)
        live = live.filter((id) => id !== other)
      }
    }
    if (shown !== sessionId) {
      onShow(sessionId)
    }
  }

  function reopenLast(): void {
    const reopened = reopenLastClosedResearchHubChatTab(scope, list, new Set(byId.keys()))
    if (!reopened) {
      return
    }
    const chatHadFocus =
      document.activeElement === document.body ||
      (document.getElementById(RESEARCH_HUB_CHAT_PANEL_ID)?.contains(document.activeElement) ??
        false)
    onShow(reopened)
    if (chatHadFocus) {
      focusComposerSoon()
    }
  }

  useResearchHubChatTabKeys(true, (command) => {
    if (command.kind === 'new') {
      plusRef.current?.click()
      return
    }
    if (command.kind === 'close') {
      if (shown) {
        close(shown)
        focusComposerSoon()
      }
      return
    }
    if (command.kind === 'reopen') {
      reopenLast()
      return
    }
    const next = cycleResearchHubChatTab(list, shown, command.direction)
    if (!next || next === shown) {
      return
    }
    const tabHadFocus = rootRef.current?.contains(document.activeElement) ?? false
    show(next)
    if (tabHadFocus) {
      focusTab(next)
    } else if (
      document.activeElement === document.body ||
      document.getElementById(RESEARCH_HUB_CHAT_PANEL_ID)?.contains(document.activeElement)
    ) {
      focusComposerSoon()
    }
  })

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, sessionId: string): void {
    const index = list.indexOf(sessionId)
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
      close(sessionId)
    } else if (event.key === 'F2') {
      event.preventDefault()
      onRenamingChange(sessionId)
    }
  }

  function dropOf(sessionId: string): ResearchHubChatTabDrop {
    if (!drag || drag.slot === null) {
      return null
    }
    const from = list.indexOf(drag.id)
    // Why: a drop on either side of the dragged tab leaves it where it is, so no bar shows.
    if (drag.slot === from || drag.slot === from + 1) {
      return null
    }
    const index = list.indexOf(sessionId)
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

  const visible = layout.compact ? (shown ? [shown] : list.slice(0, 1)) : list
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
          aria-label={translate('research.hub.tabs.label', 'Open chats')}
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
          {visible.map((sessionId) => {
            const tab = byId.get(sessionId)
            if (!tab) {
              return null
            }
            const title = researchChatDisplayTitle(tab)
            const agentLabel = formatAgentTypeLabel(tab.agentSessionAgent)
            const active = sessionId === shown
            const model = (active ? modelLabel : null) ?? knownModels?.[sessionId] ?? null
            return (
              <ResearchHubChatTab
                key={sessionId}
                tab={tab}
                title={title}
                detail={
                  model
                    ? translate('research.hub.agentModel', '{{agent}} with {{model}}', {
                        agent: agentLabel,
                        model
                      })
                    : agentLabel
                }
                active={active}
                tabStop={sessionId === tabStop}
                fill={layout.compact}
                renaming={renamingId === sessionId}
                drop={dropOf(sessionId)}
                dragging={drag?.id === sessionId}
                onShow={() => show(sessionId)}
                onClose={() => close(sessionId)}
                onRenamingChange={(next) => onRenamingChange(next ? sessionId : null)}
                onRename={(next) => onRename(tab, next)}
                onKeyDown={(event) => onTabKeyDown(event, sessionId)}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'linkMove'
                  event.dataTransfer.setData(HUB_TAB_DRAG_TYPE, sessionId)
                  // Why: dropped on an Experiment, the tab links its chat, as the old grip did.
                  event.dataTransfer.setData(
                    RESEARCH_CONVERSATION_DRAG_TYPE,
                    JSON.stringify({ tabId: tab.id, ...scope })
                  )
                  setDrag({ id: sessionId, slot: null })
                }}
                onDragOver={(event) => {
                  if (!drag || !event.dataTransfer.types.includes(HUB_TAB_DRAG_TYPE)) {
                    return
                  }
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  const rect = event.currentTarget.getBoundingClientRect()
                  const index = list.indexOf(sessionId)
                  const slot = event.clientX > rect.left + rect.width / 2 ? index + 1 : index
                  if (slot !== drag.slot) {
                    setDrag({ ...drag, slot })
                  }
                }}
                onDrop={onDrop}
                onDragEnd={() => setDrag(null)}
                renderMenu={() => (
                  <>
                    <DropdownMenuItem onSelect={() => close(sessionId)}>
                      <X aria-hidden /> {translate('research.hub.tabs.closeTab', 'Close tab')}
                      {closeShortcut && active ? (
                        <DropdownMenuShortcut>{closeShortcut}</DropdownMenuShortcut>
                      ) : null}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={list.length < 2}
                      onSelect={() => closeOthers(sessionId)}
                    >
                      <XCircle aria-hidden />{' '}
                      {translate('research.hub.tabs.closeOthers', 'Close other tabs')}
                    </DropdownMenuItem>
                    {tabMenuItems?.(tab)}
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
          tabs={list.flatMap((sessionId) => byId.get(sessionId) ?? [])}
          shownSessionId={shown}
          compact={layout.compact}
          onShow={show}
        />
      ) : null}
      <ResearchAgentPicker
        workspaceId={scope.workspaceId}
        disabled={launching}
        size="xs"
        variant="quiet"
        align="start"
        label={translate('research.hub.startWith', 'Start a chat with')}
        faceRef={plusRef}
        shortcut={newChatShortcut}
        onPick={onLaunch}
      >
        <Plus aria-hidden />
        <span className="sr-only">{translate('research.hub.newChat', 'New chat')}</span>
      </ResearchAgentPicker>
    </div>
  )
}
