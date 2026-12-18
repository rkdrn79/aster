import './research-pane-motion.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MessageSquareText } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { useMeasuredWidth } from '@/components/right-sidebar/right-sidebar-measured-width'
import {
  NativeChatSurfaceOptionsContext,
  type NativeChatSurfaceOptions
} from '@/components/native-chat/native-chat-surface-options-context'
import { NativeChatEmptyStateContext } from '@/components/native-chat/native-chat-empty-state-context'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { ResearchAgentChatPane } from './ResearchAgentChatPane'
import { launchResearchChat } from './research-chat-launch'
import { ResearchEmptyState, ResearchPageBody, ResearchPageHeader } from './ResearchPageLayout'
import { ResearchHubEmptyState } from './ResearchHubEmptyState'
import { ResearchResizableSidePane } from './ResearchResizableSidePane'
import { useResearchActiveProject } from './research-home-projects'
import { bindResearchHubChat } from './research-hub-chat'
import { useResearchHubConversations } from './research-hub-conversations'
import { seedResearchHubChatTabs } from './research-hub-chat-tabs'
import { useResearchHubReconciled } from './research-hub-chat-reconciled'
import { researchHubTerminalEntry } from './research-hub-open-chats'
import { ResearchHubStripContext, type ResearchHubStripProps } from './research-hub-strip-items'
import { useResearchHubShownTerminalId } from './research-hub-terminal-tabs'
import { RESEARCH_HUB_CHAT_PANEL_ID, researchHubChatTabDomId } from './ResearchHubChatTab'
import { ResearchHubTerminalSurface } from './ResearchHubTerminalSurface'
import { withResearchPanelContext } from './research-panel-context'
import { withWritingOutlineContext } from './research-writing-outline-context'
import {
  researchPanelDockLayout,
  setResearchPanelDockWidth,
  useResearchPanelDockLayout
} from './research-panel-dock-store'
import { useResearchPanelSubjects } from './research-panel-host'
import { ResearchPanelDock, researchPanelDockMinWidth } from './ResearchPanelDock'
import { ResearchPanelMenu } from './ResearchPanelMenu'
import { ResearchPanelDockToggle } from './ResearchPanelDockToggle'
import { expandResearchPanelDock } from './research-panel-dock-collapse'
import { useResearchHubFocusOwner } from './use-research-hub-focus-owner'
import {
  useResearchPanelDockKeys,
  useResearchPanelDockToggleKey
} from './use-research-panel-dock-keys'
import { useHubToastClearance } from './use-hub-toast-clearance'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/app-keyboard-router'
import { cn } from '@/lib/utils'
import {
  exitResearchPanelFocus,
  isEscapeBackToChat,
  isPanelFocusChord,
  keyBelongsToTarget,
  toggleResearchPanelFocus,
  useFocusedResearchPanel
} from './research-panel-focus'
import {
  clampToSidePaneBounds,
  sidePaneWidthBounds,
  type SidePaneWidthLimits
} from './research-side-pane-width'
import { selectResearchWorkspaceContext } from './research-workspace-context'

const HUB_CHAT_OPTIONS: NativeChatSurfaceOptions = {
  outline: true,
  contextPercent: true,
  oneLineComposer: true,
  turnFiles: true
}
const DOCK_LIMITS: SidePaneWidthLimits = {
  defaultWidth: 640,
  minWidth: 360,
  maxWidth: 2400,
  minSiblingWidth: 380
}
const DOCK_DEFAULT_SHARE = 0.55
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform)

/**
 * With the chat beside the panels, Esc on the hub's own controls puts the keyboard back in the
 * chat's composer. Why bubble phase on window: a panel that uses Esc itself (and says so with
 * preventDefault) keeps it. The one exception is a tooltip: keyboard focus shows one on most
 * buttons and it takes Esc to close itself, so an Esc that only closed a tooltip still goes back.
 */
function useEscapeBackToChat(enabled: boolean, focusChat: () => void): void {
  useEffect(() => {
    if (!enabled) {
      return
    }
    let tooltipOnly = false
    const beforeLayers = (event: KeyboardEvent): void => {
      tooltipOnly =
        event.key === 'Escape' &&
        document.querySelector('[data-radix-popper-content-wrapper] [role="tooltip"]') !== null
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const closedOnlyATooltip = tooltipOnly
      tooltipOnly = false
      if (
        (event.defaultPrevented && !closedOnlyATooltip) ||
        event.isComposing ||
        useAppStore.getState().activeView !== 'research-hub' ||
        !isEscapeBackToChat(event)
      ) {
        return
      }
      event.preventDefault()
      focusChat()
    }
    window.addEventListener('keydown', beforeLayers, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', beforeLayers, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [enabled, focusChat])
}

/**
 * ⌘. fills the hub with the focused column's panel and brings the chat back; Esc brings it back
 * too, unless the key belongs to a field, editor, canvas, terminal or an open menu.
 */
/** The dock slides in from its edge when it unfolds (not on every mount of the hub). */
function useUnfoldMotion(collapsed: boolean): { className: string | undefined; done: () => void } {
  const [wasCollapsed, setWasCollapsed] = useState(collapsed)
  const [unfolding, setUnfolding] = useState(false)
  if (wasCollapsed !== collapsed) {
    setWasCollapsed(collapsed)
    setUnfolding(!collapsed)
  }
  return {
    className: unfolding ? 'research-panel-in-right' : undefined,
    done: () => setUnfolding(false)
  }
}

function usePanelFocusKeys(
  projectKey: string | null,
  activePanelId: string | null,
  focusedPanelId: string | null,
  collapsed: boolean
): void {
  useEffect(() => {
    if (!projectKey || (!activePanelId && !focusedPanelId)) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      // Why the view check: the hub may stay mounted behind another page.
      if (
        event.defaultPrevented ||
        event.isComposing ||
        useAppStore.getState().activeView !== 'research-hub'
      ) {
        return
      }
      if (isPanelFocusChord(event, IS_MAC)) {
        const panelId = focusedPanelId ?? activePanelId
        if (panelId) {
          event.preventDefault()
          // Why: focusing a panel of a folded dock means showing it, so the dock unfolds first.
          if (collapsed) {
            expandResearchPanelDock(projectKey)
          }
          toggleResearchPanelFocus(projectKey, panelId)
        }
        return
      }
      if (event.key === 'Escape' && focusedPanelId && !keyBelongsToTarget(event)) {
        event.preventDefault()
        exitResearchPanelFocus()
      }
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [projectKey, activePanelId, focusedPanelId, collapsed])
}

/**
 * The project's default view: one agent chat, and beside it the panels the person opened. Pages
 * become panels here; the chat never opens one itself.
 */
export function ResearchHubPage(): React.JSX.Element {
  const context = useAppStore(useShallow(selectResearchWorkspaceContext))
  const { project } = useResearchActiveProject()
  const { hostId, workspaceId } = context
  const scope = useMemo(
    () => (hostId && workspaceId ? { hostId, workspaceId } : null),
    [hostId, workspaceId]
  )
  const projectKey = project?.key ?? workspaceId
  const { sessionId, view, hubChats, pageChats } = useResearchHubConversations(scope)
  const reconciled = useResearchHubReconciled(scope)
  const hubStrip = useMemo<ResearchHubStripProps>(
    () => ({
      strip: view?.strip ?? [],
      listed: new Set([...hubChats, ...pageChats.map(({ tab }) => tab)].map((tab) => tab.entityId)),
      reconciled
    }),
    [hubChats, pageChats, reconciled, view?.strip]
  )
  const shownTerminalId = useResearchHubShownTerminalId(scope)
  // Why the strip decides: a terminal closed elsewhere leaves it, and the chat shows again.
  const terminalShown =
    shownTerminalId && hubStrip.strip.includes(researchHubTerminalEntry(shownTerminalId))
      ? shownTerminalId
      : null
  // Why: a project the hub showed before tabs existed opens with that chat as its first tab.
  useEffect(() => {
    if (scope && sessionId) {
      seedResearchHubChatTabs(scope, sessionId)
    }
  }, [scope, sessionId])
  const layout = useResearchPanelDockLayout(projectKey)
  const collapsed = layout.collapsed
  const focusedInDock = useFocusedResearchPanel(projectKey, (id) => id in layout.panels)
  // Why: a folded dock shows nothing, so no panel can fill the hub meanwhile.
  const focusedPanelId = collapsed ? null : focusedInDock
  const unfolding = useUnfoldMotion(collapsed)
  const activeColumn =
    layout.columns.find((column) => column.id === layout.focusedColumnId) ?? layout.columns[0]
  const [containerWidth, setContainerWidth] = useState(0)
  // Why state, not a ref: the chat's header portals into this node once it exists.
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null)
  const chatRef = useRef<HTMLDivElement>(null)
  const hubRef = useRef<HTMLElement>(null)
  const measure = useMeasuredWidth(
    useCallback((width: number | null) => setContainerWidth(width ?? 0), [])
  )
  // Why read at send time: the context names what is open when the person presses send.
  const decorateMessage = useCallback(
    (_sessionId: string, text: string) =>
      withWritingOutlineContext(
        withResearchPanelContext(
          text,
          researchPanelDockLayout(projectKey),
          useResearchPanelSubjects.getState().subjects
        ),
        useAppStore.getState().settings
      ),
    [projectKey]
  )

  // Why the composer after a starter: the person reads it, edits it and sends it.
  const focusComposer = useCallback((): void => {
    requestAnimationFrame(() => {
      const editor = chatRef.current?.querySelector<HTMLElement>(
        '[data-native-chat-root="true"] [contenteditable="true"], [data-native-chat-root="true"] textarea'
      )
      editor?.focus()
    })
  }, [])
  usePanelFocusKeys(projectKey, activeColumn?.activeId ?? null, focusedPanelId, collapsed)
  useResearchPanelDockKeys(projectKey)
  useResearchPanelDockToggleKey(projectKey)
  useResearchHubFocusOwner(hubRef, Boolean(scope && projectKey))
  useEscapeBackToChat(
    Boolean(projectKey) && focusedPanelId === null && terminalShown === null,
    focusComposer
  )
  // Why memoized: the chat reads it from context, and a new element each render re-renders it.
  const emptyState = useMemo(
    () =>
      project && sessionId ? (
        <ResearchHubEmptyState project={project} sessionId={sessionId} onFilled={focusComposer} />
      ) : null,
    [focusComposer, project, sessionId]
  )

  // Why: a toast sits above the composer here instead of covering its controls.
  useHubToastClearance(Boolean(scope && projectKey))
  const title = translate('research.hub.title', 'Chat')
  if (!scope || !projectKey) {
    return (
      <section
        aria-label={title}
        className="flex min-h-0 flex-1 flex-col bg-background text-foreground"
      >
        <ResearchPageHeader title={title} />
        <ResearchPageBody>
          <ResearchEmptyState
            icon={MessageSquareText}
            title={translate('research.hub.noProject', 'No project open')}
          >
            {translate('research.hub.noProjectHint', 'Open a project to talk with its agent')}
          </ResearchEmptyState>
        </ResearchPageBody>
      </section>
    )
  }

  const bounds = sidePaneWidthBounds(containerWidth, DOCK_LIMITS)
  // Why the floor: several columns start wide enough for each to keep its minimum, when the chat can spare it.
  const autoWidth =
    containerWidth > 0
      ? Math.max(
          Math.round(containerWidth * DOCK_DEFAULT_SHARE),
          researchPanelDockMinWidth(layout.columns.length)
        )
      : DOCK_LIMITS.defaultWidth
  const dockWidth = clampToSidePaneBounds(layout.width ?? autoWidth, bounds)
  const defaultDockWidth = clampToSidePaneBounds(autoWidth, bounds)
  const agentTitle = translate('research.hub.agentTitle', 'Research agent')
  const projectName = project?.name ?? context.workspaceName ?? agentTitle

  async function launch(agent: TuiAgent): Promise<string | null> {
    if (!scope) {
      return translate('research.hub.noWorkspace', 'Choose a workspace first.')
    }
    const result = await launchResearchChat({ ...scope, agent, activate: false })
    if ('error' in result) {
      return result.error
    }
    bindResearchHubChat(scope, result.sessionId)
    return null
  }

  return (
    <section
      ref={hubRef}
      aria-label={title}
      data-research-hub=""
      className="flex min-h-0 flex-1 flex-col bg-background text-foreground"
    >
      <ResearchPageHeader
        title={title}
        heading={<div ref={setHeaderSlot} className="flex min-w-0 flex-[1_1_16rem] items-center" />}
        actions={
          <>
            <ResearchPanelMenu projectKey={projectKey} layout={layout} />
            <ResearchPanelDockToggle projectKey={projectKey} layout={layout} />
          </>
        }
      />
      <div ref={measure} className="flex min-h-0 min-w-0 flex-1">
        <ResearchHubStripContext.Provider value={hubStrip}>
          <NativeChatSurfaceOptionsContext.Provider value={HUB_CHAT_OPTIONS}>
            <NativeChatEmptyStateContext.Provider value={emptyState}>
              {/* Why hidden, not removed: a focused panel fills the hub and the chat keeps its state. */}
              <div
                ref={chatRef}
                id={RESEARCH_HUB_CHAT_PANEL_ID}
                role={sessionId ? 'tabpanel' : undefined}
                aria-labelledby={sessionId ? researchHubChatTabDomId(sessionId) : undefined}
                className={cn(
                  'flex min-h-0 min-w-0 flex-1',
                  (focusedPanelId || terminalShown) && 'hidden'
                )}
              >
                <ResearchAgentChatPane
                  className="min-w-0 flex-1"
                  workspaceId={scope.workspaceId}
                  hostId={scope.hostId}
                  boundSessionId={sessionId}
                  home={{ kind: 'hub' }}
                  title={agentTitle}
                  sessionLabel={agentTitle}
                  emptyHint={translate(
                    'research.hub.emptyHint',
                    'One chat for the whole project. Open Writing, Figures, Experiments and more as panels beside it.'
                  )}
                  visible
                  onBind={async (next) => bindResearchHubChat(scope, next)}
                  onLaunch={launch}
                  decorateMessage={decorateMessage}
                  headerSlot={headerSlot}
                  projectName={projectName}
                />
              </div>
              {terminalShown && !focusedPanelId ? (
                <ResearchHubTerminalSurface key={terminalShown} terminalTabId={terminalShown} />
              ) : null}
            </NativeChatEmptyStateContext.Provider>
          </NativeChatSurfaceOptionsContext.Provider>
        </ResearchHubStripContext.Provider>
        {layout.columns.length > 0 ? (
          <ResearchResizableSidePane
            side="end"
            label={translate('research.hub.resizeDock', 'Resize chat and panels')}
            width={dockWidth}
            fill={focusedPanelId !== null}
            // Why hidden, not removed: folded panels keep their state (unsaved files, terminals).
            hidden={collapsed}
            className={unfolding.className}
            onAnimationEnd={unfolding.done}
            bounds={bounds}
            defaultWidth={defaultDockWidth}
            // Why null at the default: a reset keeps following the window instead of pinning it.
            onWidthChange={(width) =>
              setResearchPanelDockWidth(width === defaultDockWidth ? null : width, { projectKey })
            }
          >
            <ResearchPanelDock
              projectKey={projectKey}
              layout={layout}
              active={!collapsed}
              focusedPanelId={focusedPanelId}
            />
          </ResearchResizableSidePane>
        ) : null}
      </div>
    </section>
  )
}
