import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, GripVertical, MoreHorizontal, Plus } from 'lucide-react'
import type { Tab } from '../../../../shared/tab-types'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { formatAgentTypeLabel } from '../../../../shared/agent-type-label'
import { Button } from '@/components/ui/button'
import { ShimmerText } from '@/components/ai/shimmer-text'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import NativeChatView from '@/components/native-chat/NativeChatView'
import { NativeChatPlaceholderContext } from '@/components/native-chat/native-chat-placeholder-context'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/structured-agent-session-owner'
import { RESEARCH_CONVERSATION_DRAG_TYPE } from './research-conversation-drag'
import { conversationExperiment } from '../../../../shared/research/research-conversation-context'
import { useResearchRecords } from './research-records-store'
import { linkResearchConversation } from './research-conversation-link'
import { useResearchLibrary } from './research-library-store'
import {
  researchChatAvailableForHome,
  researchConversationHome,
  type ResearchConversationHome
} from './research-conversation-home'
import { useDeleteResearchConversation } from './research-conversation-delete'
import { researchWindowSurfaceTarget } from './research-window-surface'
import { ResearchAgentPicker, ResearchAgentPickerMenuItems } from './ResearchAgentPicker'
import { NativeChatBranchNavigationContext } from '@/components/native-chat/native-chat-branch-context'
import {
  ResearchChatBranchSwitcher,
  useResearchPaneBranchNavigation
} from './ResearchChatBranchSwitcher'
import { ResearchChatSessionMenuItems } from './ResearchChatSessionMenuItems'
import { researchChatIsSubtask } from './research-chat-branches'
import { NativeChatModelReportContext } from '@/components/native-chat/native-chat-model-report-context'
import { useChatPaneText } from './research-chat-pane-text'
import { ResearchHubChatHeading } from './ResearchHubChatHeading'
import { renameChatTabHere } from './research-window-tab-actions'
import { researchChatDisplayTitle } from './research-chat-label'
import { researchChatSessionTabs } from './research-chat-session-tabs'

const EMPTY_TABS: readonly Tab[] = []

export { researchChatSessionTabs }
export { launchResearchChat, type ResearchChatLaunchResult } from './research-chat-launch'

/** A page's own chats, or the hub, which may show any chat of the workspace. */
export type ResearchAgentChatPaneHome =
  | Exclude<ResearchConversationHome, { kind: 'workbench' }>
  | { kind: 'hub' }

type ResearchAgentChatPaneProps = {
  workspaceId: string
  hostId: string
  boundSessionId: string | undefined
  home: ResearchAgentChatPaneHome
  title: string
  sessionLabel: string
  emptyHint: React.ReactNode
  /** What the composer invites instead of the coding hint, e.g. "Describe a figure…". */
  composerPlaceholder?: string
  visible: boolean
  className?: string
  /** Shown between the header and the chat, e.g. quick prompts. */
  toolbar?: React.ReactNode
  onBind: (sessionId: string | null) => Promise<void>
  /** Resolves to an error message, or null once the new chat is bound. */
  onLaunch: (agent: TuiAgent) => Promise<string | null>
  /** Rewrites what the user types in the bound chat, e.g. to attach the page's context. */
  decorateMessage?: (sessionId: string, text: string) => string
  /** Chats that belong to another pane on this page, so they are not offered here. */
  excludeSessionIds?: ReadonlySet<string>
  /**
   * Where the hub puts this chat's header: inside the page's own header line, so the page shows
   * one bar. Undefined keeps the pane's own bar; null waits for the slot to mount.
   */
  headerSlot?: HTMLElement | null
  /** The project the hub's header names before the chat title. */
  projectName?: string
}

export function ResearchAgentChatPane({
  workspaceId,
  hostId,
  boundSessionId,
  home,
  title,
  sessionLabel,
  emptyHint,
  composerPlaceholder,
  visible,
  className,
  toolbar,
  onBind,
  onLaunch,
  decorateMessage,
  excludeSessionIds,
  headerSlot,
  projectName
}: ResearchAgentChatPaneProps): React.JSX.Element {
  const copy = useChatPaneText()
  const [launching, setLaunching] = useState(false)
  // Why the chat's id: a rename left open must not carry over to the next chat shown here.
  const [renamingId, setRenamingId] = useState<string | null>(null)
  // Why: Rename puts the caret in the title, so the closing menu must not take it back.
  const renameRequested = useRef(false)
  const [reportedModel, setReportedModel] = useState<{
    sessionId: string
    label: string | null
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const deleteConversation = useDeleteResearchConversation()
  const records = useResearchRecords((state) => state.document)
  const library = useResearchLibrary((state) => state.document)
  const workspaceTabs = useAppStore(
    (state) => state.unifiedTabsByWorktree[workspaceId] ?? EMPTY_TABS
  )
  const sessions = researchChatSessionTabs(useAppStore.getState(), workspaceTabs, hostId)
  const availableSessions = sessions.filter((tab) => {
    const placement = researchConversationHome(records, library, hostId, workspaceId, tab.entityId)
    return (
      (home.kind === 'hub' || researchChatAvailableForHome(placement, home)) &&
      !excludeSessionIds?.has(tab.entityId) &&
      !researchChatIsSubtask(records, { hostId, workspaceId }, tab.entityId)
    )
  })
  const boundSession = sessions.find((tab) => tab.entityId === boundSessionId)
  const boundEntityId = boundSession?.entityId
  // Why keyed by the chat: a label reported for the chat shown before must not name this one.
  const reportModel = useCallback(
    (label: string | null) => {
      if (boundEntityId) {
        setReportedModel({ sessionId: boundEntityId, label })
      }
    },
    [boundEntityId]
  )
  const modelLabel =
    reportedModel && reportedModel.sessionId === boundEntityId ? reportedModel.label : null
  const decorateOutgoingText = useMemo(
    () =>
      decorateMessage && boundEntityId
        ? (text: string) => decorateMessage(boundEntityId, text)
        : undefined,
    [decorateMessage, boundEntityId]
  )

  useEffect(() => {
    void useResearchRecords.getState().load()
    void useResearchLibrary.getState().load()
  }, [])
  const experiments =
    records?.experiments.filter(
      (experiment) =>
        experiment.workspaceId === workspaceId &&
        experiment.hostId === hostId &&
        !experiment.archived
    ) ?? []
  const linkedExperiment =
    records && boundSession
      ? conversationExperiment(records, boundSession.id, workspaceId, hostId, boundSession.entityId)
      : null
  const sessionOwner = boundSession
    ? structuredAgentSessionOwnerForTab(useAppStore.getState(), boundSession)
    : null
  const sessionTarget = structuredAgentSessionTargetForHost(sessionOwner)
  const branchScope = useMemo(() => ({ hostId, workspaceId }), [hostId, workspaceId])
  // A branch made or opened here binds to this pane's subject, so its quick actions follow.
  const branchNavigation = useResearchPaneBranchNavigation((sessionId) => void bind(sessionId))
  const boundLabel = boundSession
    ? researchChatDisplayTitle(boundSession)
    : copy.missing(Boolean(boundSessionId))

  async function bind(sessionId: string | null): Promise<void> {
    try {
      await onBind(sessionId)
      setError(null)
    } catch (cause) {
      setError(copy.bindFailed(title, cause))
    }
  }

  async function launch(agent: TuiAgent): Promise<void> {
    if (launching) {
      return
    }
    setLaunching(true)
    setError(null)
    try {
      setError(await onLaunch(agent))
    } catch (cause) {
      setError(copy.launchFailed(title, cause))
    } finally {
      setLaunching(false)
    }
  }

  async function link(experimentId: string | null): Promise<void> {
    if (!boundSession) {
      return
    }
    try {
      await linkResearchConversation({ tabId: boundSession.id, workspaceId, hostId }, experimentId)
      setError(null)
    } catch (cause) {
      setError(copy.linkFailed(cause))
    }
  }

  async function remove(): Promise<void> {
    if (!boundSession) {
      return
    }
    try {
      await deleteConversation(boundSession, hostId)
      setError(null)
    } catch (cause) {
      setError(copy.deleteFailed(cause))
    }
  }

  const grip = boundSession ? (
    <span
      draggable
      title={copy.drag()}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'link'
        event.dataTransfer.setData(
          RESEARCH_CONVERSATION_DRAG_TYPE,
          JSON.stringify({ tabId: boundSession.id, workspaceId, hostId })
        )
      }}
    >
      <GripVertical className="size-4 cursor-grab text-muted-foreground" aria-hidden />
    </span>
  ) : null
  const branchSwitcher = boundSession ? (
    <ResearchChatBranchSwitcher
      scope={branchScope}
      sessionId={boundSession.entityId}
      onSwitch={(sessionId) => void bind(sessionId)}
    />
  ) : null
  const optionsMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={copy.optionsFor(sessionLabel)}
          title={copy.options()}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-w-64"
        onCloseAutoFocus={(event) => {
          if (renameRequested.current) {
            renameRequested.current = false
            event.preventDefault()
          }
        }}
      >
        <DropdownMenuLabel>{copy.startNew(title)}</DropdownMenuLabel>
        <ResearchAgentPickerMenuItems
          workspaceId={workspaceId}
          disabled={launching}
          onPick={(agent) => void launch(agent)}
        />
        {availableSessions.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{copy.useExisting()}</DropdownMenuLabel>
            {availableSessions.map((tab) => (
              <DropdownMenuItem
                key={tab.id}
                disabled={launching}
                onSelect={() => void bind(tab.entityId)}
              >
                <span className="min-w-0 flex-1 truncate">{researchChatDisplayTitle(tab)}</span>
                {boundSession?.id === tab.id ? <Check className="size-4" aria-hidden /> : null}
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        {boundSession ? (
          <ResearchChatSessionMenuItems
            tab={boundSession}
            experiments={experiments}
            linkedExperiment={linkedExperiment}
            openBranch={branchNavigation.open}
            onRename={
              headerSlot === undefined
                ? undefined
                : () => {
                    renameRequested.current = true
                    setRenamingId(boundSession.entityId)
                  }
            }
            onLink={(experimentId) => void link(experimentId)}
            onDelete={() => void remove()}
          />
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <div
      className={cn('min-h-0 min-w-0 flex-col', className)}
      style={{ display: visible ? 'flex' : 'none' }}
    >
      {headerSlot === undefined ? (
        // Why no min height: at its natural 37px the hairline lines up with the TeX and PDF pane
        // headers beside it in Writing.
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2">
          <div className="flex shrink-0 items-center gap-1">
            {grip}
            <h2 className="text-[13px] font-medium whitespace-nowrap">{title}</h2>
          </div>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
            <span
              className={cn(
                'min-w-0 truncate text-xs text-muted-foreground',
                // Only a bound chat reads as a chip; "No chat connected" is a note, not a control.
                boundSession && 'rounded-md bg-muted px-2 py-0.5'
              )}
              title={boundLabel}
            >
              {boundLabel}
            </span>
            {branchSwitcher}
            {optionsMenu}
          </div>
        </div>
      ) : headerSlot ? (
        createPortal(
          <ResearchHubChatHeading
            projectName={projectName ?? title}
            title={boundSession ? boundLabel : copy.noChatYet()}
            untitled={!boundSession}
            agentLabel={boundSession ? formatAgentTypeLabel(boundSession.agentSessionAgent) : null}
            modelLabel={modelLabel}
            renaming={boundSession !== undefined && renamingId === boundSession.entityId}
            onRenamingChange={(next) =>
              setRenamingId(next && boundSession ? boundSession.entityId : null)
            }
            onRename={(next) => {
              if (boundSession) {
                renameChatTabHere(boundSession.id, next)
              }
            }}
            grip={grip}
            actions={
              <>
                {branchSwitcher}
                {optionsMenu}
              </>
            }
          />,
          headerSlot
        )
      ) : null}
      {error && (
        <p role="alert" className="border-b border-border px-3 py-2 text-xs text-destructive">
          {error}
        </p>
      )}
      {toolbar}
      {boundSession && sessionTarget ? (
        <div className="min-h-0 flex-1">
          <NativeChatModelReportContext.Provider
            value={headerSlot === undefined ? null : reportModel}
          >
            <NativeChatPlaceholderContext.Provider value={composerPlaceholder ?? null}>
              <NativeChatBranchNavigationContext.Provider value={branchNavigation}>
                <NativeChatView
                  mode="structured"
                  tabId={boundSession.id}
                  // Why: a research window has no Workbench panes to split this chat into.
                  groupId={researchWindowSurfaceTarget() ? undefined : boundSession.groupId}
                  sessionId={boundSession.entityId}
                  target={sessionTarget}
                  agent={boundSession.agentSessionAgent}
                  isVisible={visible}
                  isFocusedGroup={visible}
                  decorateOutgoingText={decorateOutgoingText}
                />
              </NativeChatBranchNavigationContext.Provider>
            </NativeChatPlaceholderContext.Provider>
          </NativeChatModelReportContext.Provider>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
          {typeof emptyHint === 'string' ? (
            <p className="max-w-xs text-sm text-muted-foreground">{emptyHint}</p>
          ) : (
            emptyHint
          )}
          <ResearchAgentPicker
            workspaceId={workspaceId}
            disabled={launching}
            label={copy.startWith(title)}
            // Why outline: this pane sits beside its page's own primary (Use in paper, Compile PDF),
            // and a page shows one filled button.
            variant="outline"
            onPick={(agent) => void launch(agent)}
          >
            <Plus aria-hidden /> {copy.start()}
          </ResearchAgentPicker>
          {launching && (
            <p role="status" className="text-xs">
              <ShimmerText>{copy.starting()}</ShimmerText>
            </p>
          )}
        </div>
      )}
    </div>
  )
}
