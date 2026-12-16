import './research-figures-shell.css'
import './research-pane-motion.css'
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { ResearchPageHeader } from './ResearchPageLayout'
import { ResearchFigureAgentPane } from './ResearchFigureAgentPane'
import { ResearchFigureAgentPill } from './ResearchFigureAgentPill'
import './research-figure-history-tab'
import './research-figure-parts-tab'
import { ResearchFigureHelpSection } from './ResearchFigureHelpSection'
import { ResearchFigureNewDialog, type NewFigureDraft } from './ResearchFigureNewDialog'
import { ResearchFigureRecreateDialog } from './ResearchFigureRecreateDialog'
import type { FigureReference } from './research-figure-recreate'
import { ResearchFigurePreview } from './ResearchFigurePreview'
import { ResearchPlotView } from './ResearchPlotView'
import { ResearchFiguresNoProject, ResearchFiguresStartBody } from './ResearchFiguresEmptyStates'
import { ResearchFiguresLayout, useFiguresLayoutMode } from './ResearchFiguresLayout'
import { ResearchFiguresList } from './ResearchFiguresList'
import { ResearchFiguresStrip } from './ResearchFiguresStrip'
import {
  consumeFiguresAgentFocus,
  subscribeFiguresAgentFocus
} from './research-figures-agent-session'
import { figurePromptContext } from './research-figure-prompt-context'
import { sendFigureChatText } from './research-figure-chat-send'
import {
  AGENT_TAB_ID,
  ResearchFigureSidePanel,
  openFigureSidePanelTab,
  useActiveFigureSidePanelTab
} from './research-figure-side-panel'
import {
  sendFigureToolbarCommand,
  useFigureShortcuts,
  type FigureShortcut
} from './research-figure-shortcuts'
import {
  openFiguresSidePanel,
  toggleFiguresFocus,
  toggleFiguresSidePanel,
  useFiguresLayout
} from './research-figures-layout-mode'
import {
  canvasSelectionCount,
  manuscriptSource,
  openFigureSendTrack,
  selectedCanvasImage
} from './research-figures-page-helpers'
import { useFiguresPageRequests } from './use-figures-page-requests'
import { useFigureCanvasState } from './use-figure-canvas-state'
import {
  listedFigure,
  listedPlot,
  openFiguresProject,
  selectFigure,
  type FigureSelection,
  useFigureListAutoRefresh,
  useResearchFigures
} from './research-figures-store'
import { projectOwnerKey, type ProjectFileOwner } from './research-project-files'
import { useResearchRecords } from './research-records-store'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import { writingOwnerExperiment, type WritingProjectScope } from './research-writing-project'
import { useResearchPanelHost, usePublishResearchPanelSubject } from './research-panel-host'
import { ResearchFiguresHeaderActions, usePanelFigureList } from './ResearchFiguresHeaderActions'
import { useFiguresHostOffline } from './use-figures-host-offline'

const ResearchFigureEditor = lazy(() => import('./ResearchFigureEditor'))

function FiguresWorkspace({ scope }: { scope: WritingProjectScope }): React.JSX.Element {
  const owner = useMemo<ProjectFileOwner>(
    () => ({
      hostId: scope.hostId,
      workspaceId: scope.workspaceId,
      workspacePath: scope.workspacePath
    }),
    [scope.hostId, scope.workspaceId, scope.workspacePath]
  )
  const agentScope = useMemo(
    () => ({ hostId: scope.hostId, workspaceId: scope.workspaceId }),
    [scope.hostId, scope.workspaceId]
  )
  const linked = useResearchRecords(
    (state) =>
      (state.document ? writingOwnerExperiment(state.document.experiments, scope) : null)
        ?.manuscript
  )
  const figures = useResearchFigures(
    useShallow((state) => ({
      folder: state.folder,
      manuscript: state.manuscript,
      listing: state.listing,
      signatures: state.signatures,
      publications: state.publications,
      manuscriptSignature: state.manuscriptSignature,
      selected: state.selected,
      loading: state.loading,
      error: state.error
    }))
  )
  const { folder, manuscript, listing, signatures, selected, loading, error } = figures
  const openFigure = selected?.kind === 'figure' ? listedFigure(listing, selected.slug) : null
  const openFile =
    selected?.kind === 'file'
      ? (listing.others.find((entry) => entry.name === selected.name) ?? null)
      : null
  const mode = useFiguresLayoutMode()
  // Why a quiet state: a server that is down leaves no list to show; an empty "no figures yet" or a
  // red error would say the figures are gone.
  const offline = useFiguresHostOffline(scope.hostId)
  const offlineEmpty =
    offline &&
    listing.figures.length + listing.plots.length + listing.others.length === 0 &&
    (loading || error !== null || folder === null)
  // Why: in a hub panel the hub chat is the Figure agent; the canvas and list stay.
  const inPanel = useResearchPanelHost() !== null
  const hasFigures = listing.figures.length + listing.plots.length + listing.others.length > 0
  const panelList = usePanelFigureList(hasFigures)
  const { browsing } = panelList
  usePublishResearchPanelSubject(
    browsing
      ? null
      : openFigure
        ? `figure "${openFigure.slug}"`
        : openFile
          ? `figure file "${openFile.name}"`
          : selected?.kind === 'plot'
            ? `plot "${selected.slug}"`
            : null
  )
  const focus = useFiguresLayout((state) => state.focus)
  const sideTab = useActiveFigureSidePanelTab()
  const openSlug = selected?.kind === 'figure' ? selected.slug : null
  const openPlot = selected?.kind === 'plot' ? listedPlot(listing, selected.slug) : null
  const editorCanvas = useFigureCanvasState(openSlug)
  // Why 'plot': with a plot open the agent offers the plot requests, not the canvas ones.
  const canvas = openPlot ? 'plot' : editorCanvas
  const [newDraft, setNewDraft] = useState<NewFigureDraft | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [recreate, setRecreate] = useState<{ selected: FigureReference | null } | null>(null)
  const taken = useMemo(
    () => new Set([...listing.figures, ...listing.plots].map((figure) => figure.slug)),
    [listing]
  )
  useEffect(() => {
    let live = true
    void manuscriptSource(scope, linked).then(
      (source) => live && void openFiguresProject(owner, source)
    )
    return () => {
      live = false
    }
  }, [owner, scope, linked])
  useFigureListAutoRefresh(owner)
  useEffect(() => {
    if (consumeFiguresAgentFocus(agentScope)) {
      openFiguresSidePanel()
    }
    return subscribeFiguresAgentFocus(() => {
      if (consumeFiguresAgentFocus(agentScope)) {
        openFiguresSidePanel()
        openFigureSidePanelTab(AGENT_TAB_ID)
      }
    })
  }, [agentScope])
  const runShortcut = useCallback((shortcut: FigureShortcut) => {
    if (shortcut === 'side') {
      toggleFiguresSidePanel()
    } else if (shortcut === 'focus') {
      toggleFiguresFocus()
    } else {
      sendFigureToolbarCommand(shortcut)
    }
  }, [])
  useFigureShortcuts({ run: runShortcut, canvasSelection: canvasSelectionCount })

  const { requestHost, messageContext, quickRequest, sendRecreate, createFromDialog } =
    useFiguresPageRequests({
      owner,
      folder,
      manuscript,
      agentScope,
      openSlug,
      openPlot: openPlot?.slug ?? null,
      onRecreate: () => setRecreate({ selected: null })
    })

  const sendText = folder
    ? async (text: string): Promise<string | null> => {
        const host = requestHost()
        const track = await openFigureSendTrack(host)
        return sendFigureChatText(agentScope, figurePromptContext(host), text, track)
      }
    : null

  function openNew(draft: NewFigureDraft | null): void {
    setNewDraft(draft)
    setNewOpen(true)
  }

  const stage =
    selected?.kind === 'figure' && folder ? (
      <RecoverableRenderErrorBoundary
        boundaryId="research-figures.editor"
        surface="page"
        title={translate('research.figures.editorError.title', 'The figure editor hit an error')}
        description={translate(
          'research.figures.editorError.body',
          'Pick the figure again, or reopen the page'
        )}
      >
        <Suspense
          fallback={
            <p role="status" className="p-6 text-sm text-muted-foreground">
              {translate('research.figures.loadingEditor', 'Loading editor…')}
            </p>
          }
        >
          <ResearchFigureEditor
            key={`${projectOwnerKey(owner)}:${openFigure?.folder ?? folder}:${selected.slug}`}
            owner={owner}
            folder={openFigure?.folder ?? folder}
            slug={selected.slug}
            manuscript={manuscript}
            scope={agentScope}
            onAgentAsked={() => {
              openFigureSidePanelTab(AGENT_TAB_ID)
              openFiguresSidePanel()
            }}
          />
        </Suspense>
      </RecoverableRenderErrorBoundary>
    ) : openPlot ? (
      <ResearchPlotView
        key={`${projectOwnerKey(owner)}:${openPlot.slug}`}
        owner={owner}
        plot={openPlot}
        manuscript={manuscript}
        signatures={signatures}
      />
    ) : selected?.kind === 'file' && openFile ? (
      <ResearchFigurePreview
        owner={owner}
        file={openFile}
        workFolder={folder}
        manuscript={manuscript}
        signature={signatures[`${openFile.folder}/${openFile.name}`] ?? ''}
      />
    ) : (
      <ResearchFiguresStartBody offline={offlineEmpty} loading={loading} onNew={openNew} />
    )

  const pickFigure = (selection: FigureSelection): void => {
    selectFigure(owner, selection)
    panelList.finishBrowsing()
  }
  const figureList = (wide: boolean): React.JSX.Element => (
    <ResearchFiguresList
      owner={owner}
      folder={folder}
      manuscript={manuscript}
      manuscriptSignature={figures.manuscriptSignature}
      listing={listing}
      signatures={signatures}
      publications={figures.publications}
      selected={selected}
      wide={wide}
      onSelect={pickFigure}
      onNew={() => openNew(null)}
    />
  )
  const sideVisible = !inPanel && mode.side !== 'hidden'
  return (
    <section
      aria-label={translate('research.navigation.figures', 'Figures')}
      data-figures-shell=""
      className="flex min-h-0 flex-1 flex-col bg-background text-foreground"
    >
      <ResearchPageHeader
        title={translate('research.navigation.figures', 'Figures')}
        context={folder ?? undefined}
        actions={
          <ResearchFiguresHeaderActions
            inPanel={inPanel}
            hasList={hasFigures && !browsing}
            listOpen={panelList.open}
            onToggleList={panelList.toggle}
            onNew={() => openNew(null)}
            focus={focus}
            sideVisible={sideVisible}
            download={{ owner, browsing }}
          />
        }
      />
      {error && !offlineEmpty ? (
        <p role="alert" className="border-b border-border px-6 py-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <ResearchFiguresLayout
        sideHidden={inPanel}
        listHidden={inPanel && (browsing || !panelList.open)}
        list={figureList(false)}
        strip={
          <ResearchFiguresStrip
            owner={owner}
            listing={listing}
            signatures={signatures}
            selected={selected}
            onSelect={(selection) => selectFigure(owner, selection)}
            onNew={() => openNew(null)}
          />
        }
        center={browsing ? figureList(true) : stage}
        pill={
          inPanel ? null : (
            <ResearchFigureAgentPill
              onSend={sendText}
              onExpand={() => {
                openFigureSidePanelTab(AGENT_TAB_ID)
                openFiguresSidePanel()
              }}
            />
          )
        }
        side={
          inPanel ? null : (
            <ResearchFigureSidePanel
              context={{
                owner,
                folder,
                slug: openSlug,
                plot: openPlot?.slug ?? null,
                manuscript,
                scope: agentScope
              }}
              agent={
                <ResearchFigureAgentPane
                  scope={agentScope}
                  visible={sideVisible && sideTab === AGENT_TAB_ID}
                  onRequest={folder ? quickRequest : null}
                  onRecreate={() => setRecreate({ selected: selectedCanvasImage() })}
                  onTemplate={() => openNew({ start: 'template' })}
                  messageContext={messageContext}
                  canvas={canvas}
                  figureKey={openSlug ?? openPlot?.slug ?? null}
                  owner={owner}
                  folders={{ work: folder, figure: openFigure?.folder ?? null }}
                  onSendText={sendText}
                />
              }
            />
          )
        }
      />
      <ResearchFigureHelpSection />
      <ResearchFigureRecreateDialog
        open={recreate !== null}
        selectedImage={recreate?.selected ?? null}
        hasDrawing={canvas === 'drawn' || canvas === 'sketch'}
        onOpenChange={(open) => setRecreate(open ? { selected: null } : null)}
        onSend={sendRecreate}
      />
      <ResearchFigureNewDialog
        open={newOpen}
        folder={folder}
        existing={taken}
        draft={newDraft}
        onOpenChange={setNewOpen}
        onOpenExisting={(slug) =>
          selectFigure(
            owner,
            listedPlot(listing, slug) ? { kind: 'plot', slug } : { kind: 'figure', slug }
          )
        }
        onCreate={createFromDialog}
      />
    </section>
  )
}

/** Figures is the project's: diagrams and plots in its record tree, with their agent. */
export function ResearchFiguresPage(): React.JSX.Element {
  const context = useAppStore(useShallow(selectResearchWorkspaceContext))
  const { hostId, workspaceId, workspacePath, projectId } = context
  const name =
    context.projectName ?? context.workspaceName ?? translate('research.figures.project', 'Project')
  const scope = useMemo<WritingProjectScope | null>(
    () =>
      hostId && workspaceId && workspacePath
        ? { hostId, workspaceId, workspacePath, projectId, name }
        : null,
    [hostId, workspaceId, workspacePath, projectId, name]
  )
  if (!scope) {
    return <ResearchFiguresNoProject />
  }
  return <FiguresWorkspace key={`${scope.hostId}:${scope.workspaceId}`} scope={scope} />
}
