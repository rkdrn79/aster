import { Activity, Suspense, lazy, useEffect, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { isWebClientLocation } from '@/lib/web-client-location'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import {
  ResearchPanelHostContext,
  useResearchPanelHost,
  type ResearchPanelHost
} from './research-panel-host'
import { FileExplorerChromeContext } from '@/components/right-sidebar/file-explorer-chrome-context'
import { SidebarPanelHostContext } from '@/components/right-sidebar/sidebar-panel-host'
import type { ResearchPanel } from './research-panel-dock-layout'
import { researchPanelLabel } from './research-panel-kinds'
import { selectResearchExperimentRecord } from './research-experiment-select'
import { expectFigureSelection, selectFigure, useResearchFigures } from './research-figures-store'
import { listedPlot } from './research-figure-selection'
import { openResearchPanel } from './research-panel-dock-store'
import { createResearchShellTerminal } from './research-terminal-launch'

// Why lazy: a panel loads its page the first time it is shown, not when the hub opens.
const ResearchWritingPage = lazy(() =>
  import('./ResearchWritingPage').then((module) => ({ default: module.ResearchWritingPage }))
)
const ResearchFiguresPage = lazy(() =>
  import('./ResearchFiguresPage').then((module) => ({ default: module.ResearchFiguresPage }))
)
const ResearchExperimentWorkspace = lazy(() =>
  import('./ResearchExperimentWorkspace').then((module) => ({
    default: module.ResearchExperimentWorkspace
  }))
)
const ResearchLibraryPage = lazy(() =>
  import('./ResearchLibraryPage').then((module) => ({ default: module.ResearchLibraryPage }))
)
const ResearchRebuttalPage = lazy(() =>
  import('./ResearchRebuttalPage').then((module) => ({ default: module.ResearchRebuttalPage }))
)
const ResearchGraphPanel = lazy(() =>
  import('./ResearchGraphPanel').then((module) => ({ default: module.ResearchGraphPanel }))
)
const ResearchMemoryPanel = lazy(() =>
  import('./ResearchMemoryPanel').then((module) => ({ default: module.ResearchMemoryPanel }))
)
const FileExplorer = lazy(() => import('@/components/right-sidebar/FileExplorer'))
const ResearchTerminalPanel = lazy(() =>
  import('./ResearchTerminalPanel').then((module) => ({ default: module.ResearchTerminalPanel }))
)
const SourceControl = lazy(() => import('@/components/right-sidebar/SourceControl'))
const ResearchEditorPanel = lazy(() =>
  import('./ResearchEditorPanel').then((module) => ({ default: module.ResearchEditorPanel }))
)

/** Brings the object a link named into view: a figure, an Experiment. */
function useApplyPanelTarget(panel: ResearchPanel): void {
  const scope = useAppStore(
    useShallow((state) => {
      const context = selectResearchWorkspaceContext(state)
      return { hostId: context.hostId, workspaceId: context.workspaceId }
    })
  )
  const { kind, target, revision } = panel
  useEffect(() => {
    if (!target) {
      return
    }
    if ((kind === 'experiment' || kind === 'runs') && target) {
      void selectResearchExperimentRecord(target).catch(() => undefined)
      return
    }
    if (kind === 'figures' && scope.hostId && scope.workspaceId) {
      const owner = { hostId: scope.hostId, workspaceId: scope.workspaceId }
      const listing = useResearchFigures.getState().listing
      const selection = listedPlot(listing, target)
        ? ({ kind: 'plot', slug: target } as const)
        : ({ kind: 'figure', slug: target } as const)
      selectFigure(owner, selection)
      // Why: a figure the agent is still writing opens once the list has it.
      expectFigureSelection(owner, selection)
    }
  }, [kind, target, revision, scope.hostId, scope.workspaceId])
}

/** "Open in terminal" on a folder: a shell there, as a Terminal panel beside the files. */
function openResearchTerminalAt(cwd: string): void {
  const workspaceId = useAppStore.getState().activeWorktreeId
  const tabId = workspaceId ? createResearchShellTerminal(workspaceId, cwd) : null
  openResearchPanel({ kind: 'terminal', target: tabId }, { placement: 'side' })
}

/** The project's files, with the explorer's actions in the panel's tab bar. */
function FilesPanel(): React.JSX.Element {
  const host = useResearchPanelHost()
  const toolbarSlot = host?.toolbar ?? null
  const visible = host?.visible ?? true
  const chrome = useMemo(
    () => ({ toolbarSlot, openTerminalAt: openResearchTerminalAt }),
    [toolbarSlot]
  )
  const sidebarHost = useMemo(() => ({ visible }), [visible])
  return (
    <SidebarPanelHostContext.Provider value={sidebarHost}>
      <FileExplorerChromeContext.Provider value={chrome}>
        <FileExplorer />
      </FileExplorerChromeContext.Provider>
    </SidebarPanelHostContext.Provider>
  )
}

/** Source control for the open workspace: what changed, staging, commit and push. */
function ChangesPanel(): React.JSX.Element {
  const host = useResearchPanelHost()
  const visible = host?.visible ?? true
  const toolbarSlot = host?.toolbar ?? null
  const sidebarHost = useMemo(() => ({ visible, toolbarSlot }), [visible, toolbarSlot])
  return (
    <SidebarPanelHostContext.Provider value={sidebarHost}>
      <SourceControl />
    </SidebarPanelHostContext.Provider>
  )
}

function PanelBody({ panel }: { panel: ResearchPanel }): React.JSX.Element {
  useApplyPanelTarget(panel)
  switch (panel.kind) {
    case 'manuscript':
      return <ResearchWritingPage />
    case 'figures':
      return <ResearchFiguresPage />
    case 'runs':
      return <ResearchExperimentWorkspace pageTab="runs" />
    case 'graph':
      return <ResearchGraphPanel />
    case 'experiment':
      return <ResearchExperimentWorkspace pageTab="runs" />
    case 'library':
      return <ResearchLibraryPage />
    case 'rebuttal':
      return <ResearchRebuttalPage />
    case 'memory':
      return <ResearchMemoryPanel />
    case 'files':
      return <FilesPanel />
    case 'terminal':
      return <ResearchTerminalPanel />
    case 'changes':
      return <ChangesPanel />
    case 'editor':
      return <ResearchEditorPanel />
  }
}

const DESKTOP_ONLY_KINDS = new Set<ResearchPanel['kind']>([
  'manuscript',
  'figures',
  'runs',
  'experiment',
  'library',
  'rebuttal',
  'memory'
])

/**
 * One panel: mounted the first time it is shown, then kept with its state but paused (effects
 * stopped, nothing painted) while another tab covers it.
 */
export function ResearchPanelContent({
  panel,
  visible,
  mounted,
  toolbar = null
}: {
  panel: ResearchPanel
  visible: boolean
  /** It has been shown at least once since the hub opened. */
  mounted: boolean
  /** The tab bar's slot for the panel's controls, while it is the shown tab. */
  toolbar?: HTMLElement | null
}): React.JSX.Element | null {
  const host = useMemo<ResearchPanelHost>(
    () => ({
      panelId: panel.id,
      kind: panel.kind,
      target: panel.target,
      revision: panel.revision,
      visible,
      toolbar
    }),
    [panel.id, panel.kind, panel.target, panel.revision, visible, toolbar]
  )
  if (!mounted) {
    return null
  }
  const label = researchPanelLabel(panel.kind)
  return (
    <Activity mode={visible ? 'visible' : 'hidden'}>
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col"
        data-research-panel={panel.kind}
        role="tabpanel"
        id={`research-panel-${panel.id}`}
        aria-label={label}
      >
        <ResearchPanelHostContext.Provider value={host}>
          <RecoverableRenderErrorBoundary
            boundaryId={`research.panel.${panel.kind}`}
            surface="page"
            resetKey={panel.id}
            title={translate('research.panels.failedTitle', 'This panel failed to load')}
            description={translate(
              'research.panels.failedDescription',
              'Retry it. The chat and other panels keep working.'
            )}
          >
            {isWebClientLocation() && DESKTOP_ONLY_KINDS.has(panel.kind) ? (
              <p role="status" className="p-4 text-sm text-muted-foreground">
                {translate('research.panels.desktopOnly', '{{panel}} opens in the desktop app', {
                  panel: label
                })}
              </p>
            ) : (
              <Suspense
                fallback={
                  // Why bars, not a line of text: the page's own layout lands in the same place.
                  <div role="status" aria-busy="true" className="space-y-3 p-4">
                    <span className="sr-only">
                      {translate('research.panels.loading', 'Opening {{panel}}…', {
                        panel: label
                      })}
                    </span>
                    <div className="h-4 w-1/3 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-24 animate-pulse rounded-lg bg-muted/70 motion-reduce:animate-none" />
                    <div className="h-4 w-2/3 animate-pulse rounded bg-muted/70 motion-reduce:animate-none" />
                  </div>
                }
              >
                <PanelBody panel={panel} />
              </Suspense>
            )}
          </RecoverableRenderErrorBoundary>
        </ResearchPanelHostContext.Provider>
      </div>
    </Activity>
  )
}
