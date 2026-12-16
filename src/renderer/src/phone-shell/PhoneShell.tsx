import { Suspense, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { FolderPlus, Plus, RefreshCw } from 'lucide-react'
import { lazyWithRetry as lazy } from '@/lib/lazy-with-retry'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { cn } from '@/lib/utils'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { TerminalWorkbenchContainer } from '@/components/TerminalWorkbenchContainer'
import type { VirtualizedScrollAnchor } from '@/hooks/useVirtualizedScrollAnchor'
import { ActivePage, WorktreeSidebar } from '@/app-shell/AppWorkspaceShell'
import { CompactSidebarDrawer } from '@/app-shell/CompactSidebarDrawer'
import { useCompactDrawer } from '@/app-shell/compact-drawer-store'
import { TitlebarLeftControls } from '@/app-shell/TitlebarLeftControls'
import type { AppChromeLayout } from '@/app-shell/use-app-chrome-layout'
import { useCompactSidebarDrawer } from '@/app-shell/use-compact-sidebar-drawer'
import type { TopLevelView } from '../../../shared/ui-chrome-types'
import {
  selectPhoneScreen,
  usePhoneNavigation,
  type PhoneScreen,
  type PhoneTab
} from './phone-navigation-store'
import { phoneSessionNeedsYou, type PhoneSession } from './phone-sessions'
import { phoneSessionStatus } from './phone-session-status'
import { usePhoneTerminalPreviewPolling } from './phone-terminal-previews'
import { usePhoneWorkbenchReveal } from './phone-workbench-target'
import {
  selectActiveWorkbenchTabId,
  selectActiveWorkbenchTabLabel
} from './phone-workspace-actions'
import { PhoneAgentsScreen } from './PhoneAgentsScreen'
import { PhoneExperimentScreen } from './PhoneExperimentScreen'
import { PhoneServersSheet } from './hosts/PhoneServersSheet'
import { PhoneInboxScreen } from './inbox/PhoneInboxScreen'
import { PhoneInboxSheet } from './inbox/PhoneInboxSheet'
import { refreshPhoneInbox, usePhoneInboxEntries } from './inbox/phone-inbox-store'
import { usePhoneInboxRefresh } from './inbox/use-phone-inbox-refresh'
import { PhoneRefreshContext } from './phone-pull-refresh'
import { PhoneConnectionBanner } from './PhoneConnectionStatus'
import { PhoneHeader, PhoneHeaderAction } from './PhoneHeader'
import { PhoneHomeScreen } from './PhoneHomeScreen'
import { PhoneNewAgentScreen } from './PhoneNewAgentScreen'
import { PhoneProjectScreen } from './PhoneProjectScreen'
import { PhoneFilesScreen } from './PhoneFilesScreen'
import { PhoneRunDetailScreen } from './PhoneRunDetailScreen'
import { PhoneRunsScreen } from './PhoneRunsScreen'
import { isPhoneResearchScreen, PhoneResearchScreens } from './PhoneResearchScreens'
import { refreshAllPhoneResearchOverviews } from './phone-research-overviews'
import { usePhoneResearchRecordsBridge } from './phone-research-records-bridge'
import { PhoneTabBar, phoneTabTitle } from './PhoneTabBar'
import { PhoneTerminalComposer } from './PhoneTerminalComposer'
import { usePhoneAttention } from './use-phone-attention'
import { usePhoneNotifyOpen } from './use-phone-notify-open'
import { usePhoneNotifySettingSync } from './use-phone-notify-setting'
import { usePhoneDrawerNavigation } from './use-phone-drawer-navigation'
import { usePhoneResearchPageRedirect } from './use-phone-research-page-redirect'
import { usePhoneSessions } from './use-phone-sessions'
import { usePhoneSessionStop } from './use-phone-session-stop'
import { useVisualViewportFrame } from './use-visual-viewport-frame'

const Terminal = lazy(() => import('@/components/Terminal'))

// Why functions: the titles are read when the header draws, so a language change reaches them.
const PAGE_TITLES: Record<Exclude<TopLevelView, 'terminal'>, () => string> = {
  settings: () => translate('web.phone.settings', 'Settings'),
  tasks: () => translate('web.phone.page.tasks', 'Tasks'),
  activity: () => translate('web.phone.page.activity', 'Activity'),
  automations: () => translate('web.phone.page.automations', 'Automations'),
  space: () => translate('web.phone.page.space', 'Space'),
  skills: () => translate('web.phone.page.skills', 'Skills'),
  artifacts: () => translate('web.phone.page.artifacts', 'Artifacts'),
  mobile: () => translate('web.phone.page.phone', 'Phone'),
  'research-hub': () => 'Chat',
  'research-writing': () => 'Writing',
  'research-figures': () => 'Figures',
  'research-rebuttal': () => 'Rebuttal',
  'research-library': () => 'Library',
  'research-experiments': () => 'Experiments',
  'research-runs': () => 'Runs',
  'research-compare': () => translate('web.phone.page.compare', 'Compare'),
  'research-compute': () => translate('web.phone.plan.compute', 'Compute'),
  'research-deadlines': () => translate('web.phone.deadlines.title', 'Deadlines')
}

function PhoneTabScreen({
  tab,
  screen,
  sessions
}: {
  tab: PhoneTab
  screen: PhoneScreen | null
  sessions: PhoneSession[]
}): React.JSX.Element | null {
  if (isPhoneResearchScreen(screen)) {
    return <PhoneResearchScreens screen={screen} />
  }
  if (screen?.kind === 'project') {
    return <PhoneProjectScreen projectKey={screen.projectKey} sessions={sessions} />
  }
  if (screen?.kind === 'new-agent') {
    return (
      <PhoneNewAgentScreen initialWorktreeId={screen.worktreeId} initialPrompt={screen.prompt} />
    )
  }
  if (screen?.kind === 'experiment') {
    return <PhoneExperimentScreen worktreeId={screen.worktreeId} slug={screen.experiment} />
  }
  if (screen?.kind === 'run') {
    return (
      <PhoneRunDetailScreen
        key={`${screen.worktreeId}/${screen.experiment}/${screen.run}`}
        runRef={screen}
      />
    )
  }
  switch (tab) {
    case 'home':
      return (
        <PhoneRefreshContext value={refreshHome}>
          <PhoneHomeScreen sessions={sessions} />
        </PhoneRefreshContext>
      )
    case 'inbox':
      return (
        <PhoneRefreshContext value={refreshInbox}>
          <PhoneInboxScreen />
        </PhoneRefreshContext>
      )
    case 'agents':
      return <PhoneAgentsScreen sessions={sessions} />
    case 'runs':
      return (
        <PhoneRefreshContext value={refreshRuns}>
          <PhoneRunsScreen />
        </PhoneRefreshContext>
      )
    case 'files':
      return <PhoneFilesScreen />
  }
}

// Pulling a tab down reloads what its header's Refresh would (Home: both).
const refreshInbox = (): Promise<void> => refreshPhoneInbox({ force: true })
const refreshRuns = (): void => refreshAllPhoneResearchOverviews()
const refreshHome = (): Promise<void> => {
  refreshRuns()
  return refreshInbox()
}

/**
 * The web client's phone layout: a header, one screen, and a bottom tab bar. Sessions open the
 * desktop's own workbench full screen, and any other page renders under a Back header.
 */
export default function PhoneShell({ layout }: { layout: AppChromeLayout }): React.JSX.Element {
  useTranslation()
  usePhoneTerminalPreviewPolling()
  usePhoneDrawerNavigation()
  useCompactSidebarDrawer(true)
  const frame = useVisualViewportFrame()
  const sessions = usePhoneSessions()
  usePhoneAttention(sessions)
  usePhoneNotifyOpen(sessions)
  usePhoneNotifySettingSync()
  usePhoneInboxRefresh()
  const inboxCount = usePhoneInboxEntries().length
  const tab = usePhoneNavigation((state) => state.tab)
  const screen = usePhoneNavigation(selectPhoneScreen)
  const pop = usePhoneNavigation((state) => state.pop)
  const setActiveView = useAppStore((state) => state.setActiveView)
  const openModal = useAppStore((state) => state.openModal)
  const workbenchTabLabel = useAppStore(selectActiveWorkbenchTabLabel)
  const activeWorkbenchTabId = useAppStore(selectActiveWorkbenchTabId)
  const chatOpen = useAppStore((state) => state.activeTabType === 'agent-session')
  const push = usePhoneNavigation((state) => state.push)
  const drawerOpen = useCompactDrawer((state) => state.open)
  const scrollOffsetRef = useRef(0)
  const scrollAnchorRef = useRef<VirtualizedScrollAnchor>(null)
  usePhoneResearchPageRedirect(layout.activeView)
  const page = layout.activeView === 'terminal' ? null : layout.activeView
  const workbench = page === null && screen?.kind === 'workbench' ? screen : null
  usePhoneWorkbenchReveal(workbench?.target ?? null)
  usePhoneResearchRecordsBridge(workbench?.target.worktreeId ?? null)
  const target = workbench?.target
  // Why the active tab for a workspace screen: a new terminal or launch shows whatever it opened.
  const openTabId = target?.kind === 'session' ? target.tabId : activeWorkbenchTabId
  const openSession = target
    ? sessions.find(
        (session) => session.worktreeId === target.worktreeId && session.tabId === openTabId
      )
    : undefined
  const stopSession = usePhoneSessionStop(openSession)

  const header = page
    ? { title: PAGE_TITLES[page](), onBack: () => setActiveView('terminal') }
    : screen
      ? {
          title:
            (workbench?.target.kind === 'workspace' ? workbenchTabLabel : null) ?? screen.title,
          subtitle:
            screen.kind === 'project' || screen.kind === 'new-agent'
              ? undefined
              : [screen.subtitle, openSession ? phoneSessionStatus(openSession).label : null]
                  .filter(Boolean)
                  .join(' · '),
          onBack: pop,
          destructiveAction: workbench ? stopSession : null
        }
      : {
          title: phoneTabTitle(tab),
          actions:
            tab === 'agents' ? (
              <PhoneHeaderAction
                label={translate('web.phoneInbox.newAgentTitle', 'New agent')}
                icon={Plus}
                onClick={() =>
                  push({
                    kind: 'new-agent',
                    worktreeId: null,
                    title: translate('web.phoneInbox.newAgentTitle', 'New agent')
                  })
                }
              />
            ) : tab === 'home' ? (
              <PhoneHeaderAction
                label={translate('web.phone.home.addProject', 'Add project')}
                icon={FolderPlus}
                onClick={() => openModal('add-repo')}
              />
            ) : tab === 'inbox' ? (
              <PhoneHeaderAction
                label={translate('web.phoneInbox.refresh', 'Refresh inbox')}
                icon={RefreshCw}
                onClick={() => void refreshPhoneInbox({ force: true })}
              />
            ) : tab === 'runs' ? (
              <PhoneHeaderAction
                label={translate('web.phone.runs.refresh', 'Refresh Runs')}
                icon={RefreshCw}
                onClick={refreshAllPhoneResearchOverviews}
              />
            ) : undefined
        }

  return (
    <div
      className="fixed inset-x-0 flex flex-col overflow-hidden bg-background text-foreground"
      style={{ top: frame.top, height: frame.height }}
      data-phone-shell=""
    >
      <PhoneHeader {...header} />
      <PhoneConnectionBanner />
      <main
        className={cn(
          'relative flex min-h-0 flex-1 flex-col overflow-hidden',
          // Why: tab screens pad their own lists; a page or session would sit under a sideways notch.
          (page || workbench) && 'pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]'
        )}
      >
        {layout.shouldMountTerminalWorkbench ? (
          <TerminalWorkbenchContainer
            isVisible={workbench !== null && layout.terminalWorkbenchVisible}
          >
            <Suspense fallback={null}>
              <RecoverableRenderErrorBoundary
                boundaryId="phone.workbench"
                surface="terminal-workbench"
                resetKey="terminal"
                title={translate('web.phone.error.sessionTitle', 'This session failed to load')}
                description={translate(
                  'web.phone.error.sessionHint',
                  'Retry it. The terminal keeps running on the host.'
                )}
              >
                <Terminal />
              </RecoverableRenderErrorBoundary>
            </Suspense>
          </TerminalWorkbenchContainer>
        ) : null}
        {page ? (
          <Suspense fallback={null}>
            <RecoverableRenderErrorBoundary
              boundaryId={`phone.page.${page}`}
              surface="page"
              resetKey={page}
              title={translate('web.phone.error.pageTitle', 'This page hit an error.')}
              description={translate('web.phone.error.pageHint', 'Go back and open it again.')}
            >
              <ActivePage layout={layout} />
            </RecoverableRenderErrorBoundary>
          </Suspense>
        ) : workbench ? null : (
          <PhoneTabScreen tab={tab} screen={screen} sessions={sessions} />
        )}
      </main>
      {workbench && chatOpen ? (
        // Why: the chat brings its own composer; this keeps it off the home indicator, and drops
        // away while the keyboard is up so the composer sits right on the keys.
        <div
          aria-hidden
          className="shrink-0 bg-background"
          style={{ height: frame.keyboardOpen ? 0 : 'env(safe-area-inset-bottom)' }}
        />
      ) : workbench ? (
        <PhoneTerminalComposer />
      ) : page ? (
        // Why: a page has no tab bar to keep its last row off the home indicator.
        <div
          aria-hidden
          className="shrink-0 bg-background"
          style={{ height: frame.keyboardOpen ? 0 : 'env(safe-area-inset-bottom)' }}
        />
      ) : screen?.kind === 'new-agent' ? null : (
        <PhoneTabBar
          needsYouCount={sessions.filter((session) => phoneSessionNeedsYou(session.state)).length}
          inboxCount={inboxCount}
        />
      )}
      <PhoneInboxSheet />
      <PhoneServersSheet />
      {/* Why clipped: closed, the drawer keeps the sidebar mounted in a slot that must stay unseen;
          open, it is fixed to the viewport and escapes the clip. */}
      <div
        className="absolute inset-y-0 left-0 flex w-0 overflow-hidden"
        inert={!drawerOpen}
        aria-hidden={!drawerOpen}
      >
        <CompactSidebarDrawer
          layout={layout}
          header={<TitlebarLeftControls layout={layout} inDrawer />}
        >
          <WorktreeSidebar layout={layout} scrollRefs={{ scrollOffsetRef, scrollAnchorRef }} />
        </CompactSidebarDrawer>
      </div>
    </div>
  )
}
