import { Suspense, useRef } from 'react'
import { lazyWithRetry as lazy } from '@/lib/lazy-with-retry'
import { translate } from '@/i18n/i18n'
import Sidebar from '../components/Sidebar'
import RightSidebar from '../components/right-sidebar'
import { RecoverableRenderErrorBoundary } from '../components/error-boundaries/RecoverableRenderErrorBoundary'
import { FloatingTerminalToggleButton } from '../components/floating-terminal/FloatingTerminalToggleButton'
import { TerminalWorkbenchContainer } from '../components/TerminalWorkbenchContainer'
import type { VirtualizedScrollAnchor } from '../hooks/useVirtualizedScrollAnchor'
import { TitlebarLeftControls } from './TitlebarLeftControls'
import { CompactSidebarDrawer } from './CompactSidebarDrawer'
import { useCompactSidebarDrawer } from './use-compact-sidebar-drawer'
import { RightSidebarToggle, TitlebarMainStrip } from './TitlebarMainStrip'
import type { AppChromeLayout } from './use-app-chrome-layout'
import type { FloatingWorkspacePanelState } from './use-floating-workspace-panel'
import { ResearchWorkbench, ResearchRunStatus } from '@/features/research/ResearchWorkbench'
import { ResearchLanding } from '@/features/research/ResearchLanding'
import { ResearchSlackBackgroundTaskMonitor } from '@/features/research/ResearchSlackBackgroundTaskMonitor'
import { ResearchAgentDialogs } from '@/features/research/ResearchAgentDialogs'
import { ResearchPreviewPage } from '@/features/research/ResearchPreviewPage'
import { isResearchPage } from '@/features/research/research-navigation'
import { ResearchSplitRow } from '@/features/research/ResearchSplitRow'
import { canOpenResearchSides } from '@/features/research/research-split-open'
import { openResearchPanelLink } from '@/features/research/research-panel-link-open'
import { NativeChatPanelLinkContext } from '@/components/native-chat/NativeChatPanelLinkChip'
import { SettingsPage, usePreloadSettingsPage } from './settings-page-preload'

const Landing = lazy(() => import('../components/Landing'))
const WorktreeCreationPanel = lazy(
  () => import('../components/worktree-creation/WorktreeCreationPanel')
)
const TaskPage = lazy(() => import('../components/task-page/TaskPage'))
const AutomationsPage = lazy(() => import('../components/automations/AutomationsPage'))
const ActivityPrototypePage = lazy(() => import('../components/activity/ActivityPrototypePage'))
const SkillsPage = lazy(() => import('../components/skills/SkillsPage'))
const ArtifactsPage = lazy(() => import('../components/artifacts/ArtifactsPage'))
const WorkspaceSpacePage = lazy(() => import('../components/workspace-space/WorkspaceSpacePage'))
const MobilePage = lazy(() => import('../components/mobile/MobilePage'))
const Terminal = lazy(() => import('../components/Terminal'))

export type WorktreeSidebarScrollRefs = {
  scrollOffsetRef: React.MutableRefObject<number>
  scrollAnchorRef: React.MutableRefObject<VirtualizedScrollAnchor>
}

export function WorktreeSidebar({
  layout,
  scrollRefs
}: {
  layout: AppChromeLayout
  scrollRefs: WorktreeSidebarScrollRefs
}): React.JSX.Element {
  return (
    <RecoverableRenderErrorBoundary
      boundaryId="sidebar.worktrees"
      surface="sidebar"
      resetKey={layout.activeView}
      title={translate('auto.App.1468601e7b', 'The workspace list hit an error.')}
      description={
        layout.leftTitlebarChromeLayout.shouldMount
          ? translate(
              'auto.App.bdc71dddc9',
              'The active workspace remains open. Retry the list or switch views.'
            )
          : translate(
              'auto.App.cba0fafda5',
              'The active page remains open. Retry the list or switch views.'
            )
      }
    >
      <Sidebar
        worktreeScrollOffsetRef={scrollRefs.scrollOffsetRef}
        worktreeScrollAnchorRef={scrollRefs.scrollAnchorRef}
      />
    </RecoverableRenderErrorBoundary>
  )
}

export function ActivePage({ layout }: { layout: AppChromeLayout }): React.JSX.Element {
  const { activeView, activeWorktreeId, activePendingCreationId, creationLayoutActive } = layout
  return (
    <>
      {layout.researchUiEnabled && isResearchPage(activeView) ? (
        <ResearchPreviewPage page={activeView} />
      ) : null}
      {activeView === 'settings' ? <SettingsPage /> : null}
      {activeView === 'skills' ? <SkillsPage /> : null}
      {activeView === 'artifacts' ? <ArtifactsPage /> : null}
      {activeView === 'tasks' ? <TaskPage /> : null}
      {activeView === 'automations' ? <AutomationsPage /> : null}
      {activeView === 'activity' ? <ActivityPrototypePage /> : null}
      {activeView === 'space' ? <WorkspaceSpacePage /> : null}
      {activeView === 'mobile' ? <MobilePage /> : null}
      {activeView === 'terminal' && creationLayoutActive && activePendingCreationId ? (
        <WorktreeCreationPanel
          creationId={activePendingCreationId}
          reserveCollapsedSidebarHeaderSpace={layout.leftTitlebarChromeLayout.isFloating}
        />
      ) : null}
      {activeView === 'terminal' && !activeWorktreeId && !creationLayoutActive ? (
        layout.researchUiEnabled ? (
          <ResearchLanding />
        ) : (
          <Landing />
        )
      ) : null}
    </>
  )
}

/** The left sidebar + titlebar + page/workbench content area + right sidebar. */
export function AppWorkspaceShell(props: {
  layout: AppChromeLayout
  floatingWorkspace: FloatingWorkspacePanelState
}): React.JSX.Element {
  const { layout, floatingWorkspace } = props
  const titlebarLeftControls = <TitlebarLeftControls layout={layout} />
  const titlebarMainStrip = <TitlebarMainStrip layout={layout} />
  // Why: keep virtualized scroll memory above the sidebar's workspace/landing remount so the left list doesn't restart at scrollTop 0.
  const scrollOffsetRef = useRef(0)
  const scrollAnchorRef = useRef<VirtualizedScrollAnchor>(null)
  const sidebarScrollRefs = { scrollOffsetRef, scrollAnchorRef }
  usePreloadSettingsPage()
  useCompactSidebarDrawer(layout.compactViewport)
  const compactSidebarDrawer = layout.compactViewport ? (
    <CompactSidebarDrawer
      layout={layout}
      header={<TitlebarLeftControls layout={layout} inDrawer />}
    >
      <WorktreeSidebar layout={layout} scrollRefs={sidebarScrollRefs} />
    </CompactSidebarDrawer>
  ) : null

  // Why: with projects side by side, the main column's files and source control stay in that
  // column instead of past the last side; the research layout keeps it there split or not.
  const splitEnabled = layout.researchUiEnabled && canOpenResearchSides()
  // Why: keep the shell mounted for layout stability (heavy panels disconnect while closed); unmount on the distraction-free tasks view.
  const rightSidebar = layout.showRightSidebarControls ? (
    <div className="contents">
      <RecoverableRenderErrorBoundary
        boundaryId="right-sidebar"
        surface="right-sidebar"
        resetKey={
          layout.rightSidebarTab === 'explorer'
            ? `${layout.rightSidebarTab}:${layout.rightSidebarExplorerView}`
            : layout.rightSidebarTab
        }
        title={translate('auto.App.ed6b168d00', 'The right sidebar hit an error.')}
        description={translate(
          'auto.App.8d1e160ed1',
          'Retry the sidebar or switch tabs to reload this surface.'
        )}
      >
        <RightSidebar />
      </RecoverableRenderErrorBoundary>
    </div>
  ) : null

  return (
    // Why: workspace activation is a hot path; activeWorktreeId in reset keys would remount whole surfaces during wake.
    <RecoverableRenderErrorBoundary
      boundaryId="app.workspace-shell"
      surface="workspace-shell"
      resetKey={layout.activeView}
      title={translate('auto.App.df1d56bf87', 'The workspace shell hit an error.')}
      description={translate(
        'auto.App.8504ddf267',
        'The app is still running. Retry the shell or use the menu to report the crash details.'
      )}
    >
      {layout.researchUiEnabled ? <ResearchSlackBackgroundTaskMonitor /> : null}
      {layout.researchUiEnabled ? <ResearchAgentDialogs /> : null}
      {/* Why data-inset: app-shell.css floats the sidebar and main area as rounded panels on the shell. */}
      <div className="app-shell-row flex flex-row flex-1 min-h-0 overflow-hidden" data-inset="true">
        {/* Why: the shell's top gap above the panels is window chrome too, so it moves the window like
            the title strips under it (and yields to a focused terminal the same way they do). */}
        <div
          aria-hidden
          className="fixed inset-x-0 top-0 h-[var(--shell-gap)]"
          data-terminal-focus-release-surface="true"
        />
        {/* Why: keep the non-workspace titlebar inside this left+center wrapper so it doesn't span over the right-sidebar column. */}
        <div className="flex flex-col flex-1 min-w-0 min-h-0">
          {/* Why: workspace view drops the full-width titlebar so tab groups extend to the top; settings/landing/tasks keep it. */}
          {!layout.leftTitlebarChromeLayout.shouldMount ? (
            <div className="titlebar">
              <div className="flex items-center shrink-0 mr-2">{titlebarLeftControls}</div>
              {titlebarMainStrip}
            </div>
          ) : null}
          <div className="app-shell-panels flex flex-row flex-1 min-h-0 overflow-hidden">
            {layout.showSidebar ? (
              layout.leftTitlebarChromeLayout.shouldMount ? (
                /* Why: when the sidebar is collapsed, take this titlebar-height header out of flex layout so the terminal/editor reclaim the left edge. */
                <div
                  data-sidebar-open={layout.sidebarOpen}
                  className={`app-shell-sidebar flex min-h-0 flex-col shrink-0${layout.sidebarOpen ? ' min-w-0' : ' relative w-0 overflow-visible'}`}
                  style={
                    layout.sidebarOpen
                      ? { width: 'var(--workspace-sidebar-live-width, 220px)' }
                      : undefined
                  }
                >
                  <div
                    // Why: floating titlebar-left occludes the center column's border-l seam; border-r restores that line, w-max sizes it to its own controls.
                    className={`titlebar-left${
                      layout.leftTitlebarChromeLayout.isFloating
                        ? ' titlebar-left-floating absolute top-0 left-0 z-10 w-max border-r border-border'
                        : ''
                    }`}
                    style={{
                      // Why: custom sidebar appearances are scoped to the sidebar root; mirror those vars onto the header in the same left-column panel.
                      ...(layout.sidebarOpen ? layout.leftSidebarStyle : undefined),
                      // Why: size from the wrapper's live width so the header tracks in-flight drag resizes (persisted to Zustand only on mouseup).
                      width: layout.sidebarOpen ? '100%' : undefined
                    }}
                  >
                    {titlebarLeftControls}
                  </div>
                  {/* Why: flex-1/min-h-0 slot needed under the fixed 36px header, else the sidebar collapses to content height and loses its scroll viewport. */}
                  {compactSidebarDrawer ?? (
                    <div className="flex min-h-0 flex-1">
                      <WorktreeSidebar layout={layout} scrollRefs={sidebarScrollRefs} />
                    </div>
                  )}
                </div>
              ) : (
                (compactSidebarDrawer ?? (
                  <WorktreeSidebar layout={layout} scrollRefs={sidebarScrollRefs} />
                ))
              )
            ) : null}
            <ResearchSplitRow
              enabled={splitEnabled}
              visible={layout.researchSplitVisible}
              aside={splitEnabled ? rightSidebar : null}
            >
              <div className="app-shell-main flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">
                {/* Why: automations/artifacts own their page headers; the stacked titlebar would be an empty 36px stripe. */}
                {layout.stackedSidebarOpen &&
                layout.activeView !== 'automations' &&
                layout.activeView !== 'artifacts' ? (
                  <div className="titlebar">{titlebarMainStrip}</div>
                ) : null}
                <div className="relative flex flex-1 min-w-0 min-h-0 overflow-hidden">
                  {/* Why: match the RightSidebar header's 36px/top-0 so the toggle's vertical center is identical open vs closed — else the icon jitters. */}
                  {layout.workspaceChromeActive && !layout.rightSidebarOpen && (
                    <div
                      className="absolute top-0 z-10 flex items-center h-[36px]"
                      style={
                        {
                          // Why: --window-controls-width keeps the toggle clear of the fixed window-controls overlay (138px on custom chrome, 0px otherwise); no internal spacer — one would cover the pane-actions Ellipsis button with an unclickable div.
                          right: 'var(--window-controls-width)',
                          WebkitAppRegion: 'no-drag'
                        } as React.CSSProperties
                      }
                    >
                      {layout.showRightSidebarControls ? <RightSidebarToggle /> : null}
                    </div>
                  )}
                  <div className="flex flex-1 min-w-0 min-h-0 flex-col">
                    {layout.researchUiEnabled &&
                    layout.activeView === 'terminal' &&
                    layout.activeWorktreeId !== null &&
                    !layout.creationLayoutActive ? (
                      <RecoverableRenderErrorBoundary
                        boundaryId="research.workbench"
                        surface="page"
                        resetKey="research"
                        title="This panel failed to load"
                        description="Retry it. Your workspace is still open below."
                      >
                        <ResearchWorkbench />
                      </RecoverableRenderErrorBoundary>
                    ) : null}
                    {layout.shouldMountTerminalWorkbench ? (
                      <TerminalWorkbenchContainer isVisible={layout.terminalWorkbenchVisible}>
                        <Suspense fallback={null}>
                          <RecoverableRenderErrorBoundary
                            boundaryId="terminal.workbench"
                            surface="terminal-workbench"
                            resetKey="terminal"
                            title={translate(
                              'auto.App.5a9519aef0',
                              'The workspace workbench hit an error.'
                            )}
                            description={translate(
                              'auto.App.98d4ea2823',
                              'Terminal, browser, or editor rendering failed in this workspace. Retry to remount it.'
                            )}
                          >
                            {/* Why: the Code layout's chats open panel links into the project's hub too. */}
                            <NativeChatPanelLinkContext.Provider
                              value={layout.researchUiEnabled ? openResearchPanelLink : null}
                            >
                              <Terminal />
                            </NativeChatPanelLinkContext.Provider>
                          </RecoverableRenderErrorBoundary>
                        </Suspense>
                      </TerminalWorkbenchContainer>
                    ) : null}
                    {layout.researchUiEnabled && layout.terminalWorkbenchVisible ? (
                      <ResearchRunStatus />
                    ) : null}
                    <Suspense fallback={null}>
                      <RecoverableRenderErrorBoundary
                        boundaryId={`page.${layout.activeView}`}
                        surface="page"
                        resetKey={layout.activeView}
                        title={translate('auto.App.b7a714db1e', 'This page hit an error.')}
                        description={translate(
                          'auto.App.03a14f6b5b',
                          'Retry the page or navigate to another Aster view.'
                        )}
                      >
                        <NativeChatPanelLinkContext.Provider
                          value={layout.researchUiEnabled ? openResearchPanelLink : null}
                        >
                          <ActivePage layout={layout} />
                        </NativeChatPanelLinkContext.Provider>
                      </RecoverableRenderErrorBoundary>
                    </Suspense>
                  </div>
                  {/* Why: the research layout keeps the floating workspace on its shortcut, like its status bar does. */}
                  {floatingWorkspace.showToggleButton && !layout.researchUiEnabled ? (
                    <FloatingTerminalToggleButton
                      open={floatingWorkspace.open}
                      onToggle={() => floatingWorkspace.setOpenWithFocus((open) => !open)}
                    />
                  ) : null}
                </div>
              </div>
            </ResearchSplitRow>
          </div>
        </div>
        {splitEnabled ? null : rightSidebar}
      </div>
    </RecoverableRenderErrorBoundary>
  )
}
