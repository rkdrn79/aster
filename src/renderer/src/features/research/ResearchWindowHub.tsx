import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/app-keyboard-router'
import { getShortcutPlatform } from '@/lib/shortcut-platform'
import { useAppStore } from '@/store'
import { useEditorExternalWatch } from '@/hooks/useEditorExternalWatch'
import { keybindingMatchesAction } from '../../../../shared/keybindings'
import { resolveWindowShortcutAction } from '../../../../shared/window-shortcut-policy'
import { uiZoomFactorFromLevel } from '../../../../shared/ui-zoom-level'
import type {
  ResearchWindowPage,
  ResearchWindowTarget
} from '../../../../shared/research-page-window'
import { ResearchHubPage } from './ResearchHubPage'
import { ResearchPreviewPage } from './ResearchPreviewPage'
import { ResearchWindowHostBanner } from './ResearchWindowHostBanner'
import { ResearchWindowEditorCloseHost } from './ResearchWindowEditorCloseHost'
import { useResearchFileOpenRouting } from './research-file-open'
import { bindResearchHubChat } from './research-hub-chat'
import { isResearchPage, openResearchView } from './research-navigation'
import type { ResearchPanelKind } from './research-panel-dock-layout'
import { openResearchPanel } from './research-panel-dock-store'
import { openResearchPageByIndex } from './research-page-shortcuts'
import {
  ResearchPageHeaderChromeContext,
  type ResearchPageHeaderChrome
} from './research-page-header-chrome'
import { useResearchWindowChatRequest } from './research-window-surface'
import { selectResearchWorkspaceContext } from './research-workspace-context'

// Why 68px over the zoom: the traffic lights keep their window-point size at any UI zoom, and
// span 20 to 72 points; the header starts 8px in, on the inset shell.
const TRAFFIC_LIGHTS_INSET = 'calc(68px / var(--ui-zoom-factor, 1) + 0.5rem)'

const PAGE_PANELS: Record<Exclude<ResearchWindowPage, 'research-chats'>, ResearchPanelKind> = {
  'research-experiments': 'runs',
  'research-writing': 'manuscript',
  'research-figures': 'figures',
  'research-rebuttal': 'rebuttal',
  'research-library': 'library'
}

/** A project window's page (opened again from the main window, or by ⌘K): its panel in the hub. */
export function showResearchWindowPageInHub(page: ResearchWindowPage): void {
  if (page !== 'research-chats') {
    openResearchPanel({ kind: PAGE_PANELS[page] })
  }
  openResearchView('research-hub')
}

/** Keeps `--ui-zoom-factor` current here; the main window publishes its own, this window follows it. */
function useZoomFactorVariable(): void {
  useEffect(() => {
    const publish = (): void => {
      const level = window.api?.ui?.getZoomLevel?.() ?? 0
      document.documentElement.style.setProperty(
        '--ui-zoom-factor',
        String(uiZoomFactorFromLevel(level))
      )
    }
    publish()
    // Why resize: a zoom change resizes the CSS viewport, and no other event reaches this window.
    window.addEventListener('resize', publish)
    return () => window.removeEventListener('resize', publish)
  }, [])
}

/**
 * The window's own keys; the hub's (⌘W, ⌘⇧T, ⌘⌥←/→, ⌘⌥\, ⌘T) come with it. ⌘1… opens the pages in
 * the sidebar's order as the main window does, and ⌘W on a full page goes back to the hub.
 */
function useResearchWindowHubKeys(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing || event.repeat) {
        return
      }
      const { keybindings, activeView } = useAppStore.getState()
      const platform = getShortcutPlatform()
      const app = { context: 'app' } as const
      const action = resolveWindowShortcutAction(event, platform, keybindings, app)
      if (action?.type === 'jumpToWorktreeIndex') {
        event.preventDefault()
        openResearchPageByIndex(action.index)
        return
      }
      if (
        activeView !== 'research-hub' &&
        keybindingMatchesAction('tab.close', event, platform, keybindings, app)
      ) {
        event.preventDefault()
        openResearchView('research-hub')
      }
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [])
}

/** A chat this window was asked to show (a notification, a branch): the hub's chat, once it is here. */
function useResearchWindowChatRequests(workspaceId: string): void {
  const seq = useResearchWindowChatRequest((state) => state.seq)
  const tabs = useAppStore((state) => state.unifiedTabsByWorktree[workspaceId])
  useEffect(() => {
    const { tabId } = useResearchWindowChatRequest.getState()
    const tab = tabId ? tabs?.find((entry) => entry.id === tabId) : undefined
    const { hostId } = selectResearchWorkspaceContext(useAppStore.getState())
    if (!tab || !hostId) {
      return
    }
    useResearchWindowChatRequest.setState({ tabId: null })
    bindResearchHubChat({ hostId, workspaceId }, tab.entityId)
    openResearchView('research-hub')
  }, [seq, tabs, workspaceId])
}

function ChromeButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

function useWindowChrome(onHub: boolean, onOpenInMain: () => void): ResearchPageHeaderChrome {
  const { t } = useTranslation()
  const isMac = getShortcutPlatform() === 'darwin'
  return useMemo(
    () => ({
      leftInset: isMac ? TRAFFIC_LIGHTS_INSET : '1.5rem',
      rightInset: '0.75rem',
      // Why no name here: the hub's heading names the project, as in the main window.
      leading: onHub ? undefined : (
        <ChromeButton
          label={t('research.window.backToChat', 'Back to chat')}
          onClick={() => openResearchView('research-hub')}
        >
          <ArrowLeft aria-hidden />
        </ChromeButton>
      ),
      trailing: (
        <ChromeButton
          label={t('research.window.openInMain', 'Open in main window')}
          onClick={onOpenInMain}
        >
          <ExternalLink aria-hidden />
        </ChromeButton>
      )
    }),
    [isMac, onHub, onOpenInMain, t]
  )
}

/**
 * A project window: the main window's hub for its project (chat tabs, the panel dock, + Panel)
 * on the same inset shell, without the sidebar. The hub's header is the window's title bar: it
 * starts after the traffic lights and ends with the way back to the main window.
 */
export function ResearchWindowHub({
  target,
  ready,
  waitingForMain,
  onOpenInMain
}: {
  target: ResearchWindowTarget
  ready: boolean
  waitingForMain: boolean
  onOpenInMain: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const activeView = useAppStore((state) => state.activeView)
  useZoomFactorVariable()
  useResearchWindowHubKeys()
  // Why: files open here as this window's Editor panels, and a file changed on disk (by the main
  // window, an agent) reloads or warns as in the main window.
  useResearchFileOpenRouting(true)
  useEditorExternalWatch()
  useResearchWindowChatRequests(target.workspaceId)
  const firstPageShown = useRef(false)
  useEffect(() => {
    if (ready && !firstPageShown.current) {
      firstPageShown.current = true
      showResearchWindowPageInHub(target.page)
    }
  }, [ready, target.page])
  useEffect(() => {
    // Why: this window has no Workbench, so a page that asks for it gets the hub.
    if (!isResearchPage(activeView)) {
      openResearchView('research-hub')
    }
  }, [activeView])
  const fullPage = isResearchPage(activeView) && activeView !== 'research-hub' ? activeView : null
  const chrome = useWindowChrome(fullPage === null, onOpenInMain)
  return (
    <div className="flex h-screen min-h-0 flex-col bg-shell p-2 text-foreground">
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] bg-background">
        {ready ? (
          <>
            <ResearchPageHeaderChromeContext.Provider value={chrome}>
              {fullPage ? <ResearchPreviewPage page={fullPage} /> : <ResearchHubPage />}
            </ResearchPageHeaderChromeContext.Provider>
            <ResearchWindowEditorCloseHost />
            {/* Why under the page: the header is the title bar, so it stays on top. */}
            <div className="shrink-0 border-t border-border empty:hidden">
              <ResearchWindowHostBanner />
            </div>
          </>
        ) : (
          <>
            <div aria-hidden className="h-12 shrink-0 [-webkit-app-region:drag]" />
            <p role="status" className="px-6 text-sm text-muted-foreground">
              {waitingForMain
                ? t('research.window.waitingForMain', 'Waiting for the main window…')
                : t('research.window.loading', 'Loading…')}
            </p>
          </>
        )}
      </main>
    </div>
  )
}
