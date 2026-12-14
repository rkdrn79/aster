import { useCallback, useMemo, useState } from 'react'
import { MessageSquareText } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { useMeasuredWidth } from '@/components/right-sidebar/right-sidebar-measured-width'
import {
  NativeChatSurfaceOptionsContext,
  type NativeChatSurfaceOptions
} from '@/components/native-chat/native-chat-surface-options-context'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { ResearchAgentChatPane } from './ResearchAgentChatPane'
import { launchResearchChat } from './research-chat-launch'
import { ResearchEmptyState, ResearchPageBody, ResearchPageHeader } from './ResearchPageLayout'
import { ResearchResizableSidePane } from './ResearchResizableSidePane'
import { useResearchActiveProject } from './research-home-projects'
import { bindResearchHubChat } from './research-hub-chat'
import { useResearchHubConversations } from './research-hub-conversations'
import { withResearchPanelContext } from './research-panel-context'
import {
  researchPanelDockLayout,
  setResearchPanelDockWidth,
  useResearchPanelDockLayout
} from './research-panel-dock-store'
import { useResearchPanelSubjects } from './research-panel-host'
import { ResearchPanelDock, researchPanelDockMinWidth } from './ResearchPanelDock'
import { ResearchPanelMenu } from './ResearchPanelMenu'
import { useHubToastClearance } from './use-hub-toast-clearance'
import {
  clampToSidePaneBounds,
  sidePaneWidthBounds,
  type SidePaneWidthLimits
} from './research-side-pane-width'
import { selectResearchWorkspaceContext } from './research-workspace-context'

const HUB_CHAT_OPTIONS: NativeChatSurfaceOptions = { outline: true, contextPercent: true }
const DOCK_LIMITS: SidePaneWidthLimits = {
  defaultWidth: 640,
  minWidth: 360,
  maxWidth: 2400,
  minSiblingWidth: 380
}
const DOCK_DEFAULT_SHARE = 0.55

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
  const { sessionId } = useResearchHubConversations(scope)
  const layout = useResearchPanelDockLayout(projectKey)
  const [containerWidth, setContainerWidth] = useState(0)
  const measure = useMeasuredWidth(
    useCallback((width: number | null) => setContainerWidth(width ?? 0), [])
  )
  // Why read at send time: the context names what is open when the person presses send.
  const decorateMessage = useCallback(
    (_sessionId: string, text: string) =>
      withResearchPanelContext(
        text,
        researchPanelDockLayout(projectKey),
        useResearchPanelSubjects.getState().subjects
      ),
    [projectKey]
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
      aria-label={title}
      data-research-hub=""
      className="flex min-h-0 flex-1 flex-col bg-background text-foreground"
    >
      <ResearchPageHeader
        title={title}
        context={project?.name ?? context.workspaceName ?? undefined}
        actions={<ResearchPanelMenu projectKey={projectKey} layout={layout} />}
      />
      <div ref={measure} className="flex min-h-0 min-w-0 flex-1">
        <NativeChatSurfaceOptionsContext.Provider value={HUB_CHAT_OPTIONS}>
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
              'One chat for the whole project. Open the manuscript, figures, runs and more as panels beside it.'
            )}
            visible
            onBind={async (next) => bindResearchHubChat(scope, next)}
            onLaunch={launch}
            decorateMessage={decorateMessage}
          />
        </NativeChatSurfaceOptionsContext.Provider>
        {layout.columns.length > 0 ? (
          <ResearchResizableSidePane
            side="end"
            label={translate('research.hub.resizeDock', 'Resize chat and panels')}
            width={dockWidth}
            bounds={bounds}
            defaultWidth={defaultDockWidth}
            // Why null at the default: a reset keeps following the window instead of pinning it.
            onWidthChange={(width) =>
              setResearchPanelDockWidth(width === defaultDockWidth ? null : width, { projectKey })
            }
          >
            <ResearchPanelDock projectKey={projectKey} layout={layout} />
          </ResearchResizableSidePane>
        ) : null}
      </div>
    </section>
  )
}
