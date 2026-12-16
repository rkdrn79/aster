import './research-pane-motion.css'
import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { BookOpen } from 'lucide-react'
import type { PdfNavigationRequest } from '@/components/editor/PdfViewer'
import { createBrowserUuid } from '@/lib/browser-uuid'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import {
  isPaperInScope,
  libraryScopeKey,
  type LibraryPaper,
  type LibraryScope,
  type PaperHighlight
} from '../../../../shared/research/research-library'
import {
  ResearchLibraryAddActions,
  ResearchLibraryDropHint,
  ResearchLibraryEmptyPapers,
  ResearchLibraryLoading
} from './ResearchLibraryAddActions'
import { ResearchLibraryAddDialog } from './research-library-add-dialog'
import { ResearchLibraryPaperForm, type PaperDraft } from './research-library-paper-form'
import {
  ResearchLibraryPaperList,
  filterLibraryPapers,
  newestFirst
} from './research-library-paper-list'
import { useLibraryListState } from './research-library-list-state'
import { useResearchLibraryIntake } from './use-research-library-intake'
import { researchRecordsReachable } from './research-host-records'
import { ResearchLibraryPaperPanel, type PaperPanelTab } from './research-library-paper-panel'
import {
  addLibraryPaper,
  addPaperHighlight,
  updateLibraryPaper
} from './research-library-paper-records'
import { ResearchLibraryReader, libraryPaperPdfFile } from './research-library-reader'
import { ResearchLibrarySplitLayout } from './ResearchLibrarySplitLayout'
import { useResearchPanelHost, usePublishResearchPanelSubject } from './research-panel-host'
import { sendToResearchHubChat } from './research-hub-send'
import {
  buildReadingPrompt,
  sendReadingPrompt,
  type ReadingRequest
} from './research-library-reading-agent'
import { useReadingLanguage } from './research-reading-language'
import type { ReaderSelectionAction } from './research-library-selection-toolbar'
import { useResearchLibrary } from './research-library-store'
import {
  consumeLibraryAgentFocus,
  subscribeLibraryAgentFocus
} from './research-library-agent-focus'
import { ResearchEmptyState, ResearchPageBody, ResearchPageHeader } from './ResearchPageLayout'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import { RESEARCH_SKILLS } from './research-skill-pointers'

const NO_HIGHLIGHTS: readonly PaperHighlight[] = []

function ResearchLibraryWorkspace({ scope }: { scope: LibraryScope }): React.JSX.Element {
  const document = useResearchLibrary((state) => state.document)
  const saving = useResearchLibrary((state) => state.saving)
  const loading = useResearchLibrary((state) => state.loading)
  const storeError = useResearchLibrary((state) => state.error)
  // Why: in a hub panel the hub chat reads with the person; a link may name the paper to open.
  const panel = useResearchPanelHost()
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(panel?.target ?? null)
  const [mode, setMode] = useState<'read' | 'edit' | 'new'>('read')
  const [panelTab, setPanelTab] = useState<PaperPanelTab>('overview')
  const scopeKey = libraryScopeKey(scope)
  const panelTarget = panel?.target ?? null
  const panelRevision = panel?.revision ?? 0
  // Why: a hub panel is narrow whatever the window is. Opened on a paper (a link from the chat) it
  // reads that paper; opened from the sidebar it starts on the list, and picking a paper closes it.
  const [listOpen, setListOpen] = useState(() =>
    panel === null ? window.innerWidth >= 1440 : panelTarget === null
  )
  useEffect(() => {
    if (panelTarget) {
      setSelectedPaperId(panelTarget)
      setMode('read')
      setListOpen(false)
    }
  }, [panelTarget, panelRevision])
  useEffect(() => {
    const focus = (): void => {
      if (consumeLibraryAgentFocus(scopeKey)) {
        setPanelTab('agent')
      }
    }
    const unsubscribe = subscribeLibraryAgentFocus(focus)
    focus()
    return unsubscribe
  }, [scopeKey])
  const [navigation, setNavigation] = useState<PdfNavigationRequest | null>(null)

  const [language, setLanguage] = useReadingLanguage()
  const [actionError, setActionError] = useState<string | null>(null)
  const canImportFiles = scope.hostId === 'local' && Boolean(window.api.researchLibrary?.importPdf)
  const serverReachable = researchRecordsReachable(scope.hostId)
  const query = useLibraryListState((state) => state.query)
  const filter = useLibraryListState((state) => state.filter)

  const papers = useMemo(
    () =>
      (document?.papers ?? []).filter((paper) => isPaperInScope(paper, scope)).sort(newestFirst),
    [document, scope]
  )
  const shownPapers = useMemo(
    () => filterLibraryPapers(papers, query, filter),
    [papers, query, filter]
  )
  const highlightsByPaper = useMemo(() => {
    const grouped = new Map<string, PaperHighlight[]>()
    for (const highlight of document?.highlights ?? []) {
      grouped.set(highlight.paperId, [...(grouped.get(highlight.paperId) ?? []), highlight])
    }
    return grouped
  }, [document])
  const highlightCounts = useMemo(
    () => new Map([...highlightsByPaper].map(([id, entries]) => [id, entries.length])),
    [highlightsByPaper]
  )
  const selectedPaper = papers.find((paper) => paper.id === selectedPaperId) ?? papers[0] ?? null
  const selectedHighlights = selectedPaper
    ? (highlightsByPaper.get(selectedPaper.id) ?? NO_HIGHLIGHTS)
    : NO_HIGHLIGHTS
  const unread = papers.filter((paper) => paper.status === 'unread').length
  usePublishResearchPanelSubject(selectedPaper ? `paper "${selectedPaper.title}"` : null)

  function openPaper(paperId: string): void {
    setSelectedPaperId(paperId)
    setMode('read')
    setActionError(null)
    if (panel) {
      setListOpen(false)
    }
  }

  const {
    root,
    addOpen,
    setAddOpen,
    pastedReference,
    clearPastedReference,
    dropping,
    dropProps,
    openAddWith,
    copyShownBibtex,
    saveShownBibtex,
    importPdf,
    importBibliography,
    attachPdf,
    importingBibliography,
    bibliographyProgress
  } = useResearchLibraryIntake({
    scope,
    canImportFiles,
    shownPapers,
    openPaper,
    onError: setActionError
  })

  async function sendRequest(paper: LibraryPaper, request: ReadingRequest): Promise<string | null> {
    const file = libraryPaperPdfFile(paper)
    const prompt = buildReadingPrompt(
      { paper, pdfAbsolutePath: file?.absolutePath ?? null, language },
      request
    )
    if (panel) {
      return sendToResearchHubChat(scope, prompt, RESEARCH_SKILLS.literature)
    }
    const result = await sendReadingPrompt(scope, prompt)
    if (!result.ok) {
      return result.message
    }
    setPanelTab('agent')
    return null
  }

  async function handleSelection(action: ReaderSelectionAction): Promise<string | null> {
    if (!selectedPaper) {
      return translate('research.library.page.choosePaper', 'Choose a paper first.')
    }
    if (action.kind === 'highlight') {
      try {
        await addPaperHighlight(selectedPaper.id, action.selection, action.color)
        return null
      } catch (cause) {
        return translate(
          'research.library.page.highlightFailed',
          'Highlight was not saved. {{error}}',
          {
            error: String(cause)
          }
        )
      }
    }
    return sendRequest(
      selectedPaper,
      action.kind === 'ask'
        ? { kind: 'ask', question: action.question, selection: action.selection }
        : { kind: action.kind, selection: action.selection }
    )
  }

  async function savePaper(draft: PaperDraft): Promise<void> {
    if (mode === 'edit' && selectedPaper) {
      await updateLibraryPaper(selectedPaper.id, (current) => ({ ...current, ...draft }))
      setMode('read')
      return
    }
    const now = new Date().toISOString()
    const paper: LibraryPaper = {
      ...draft,
      id: createBrowserUuid(),
      scope,
      status: 'unread',
      createdAt: now,
      updatedAt: now
    }
    await addLibraryPaper(paper)
    openPaper(paper.id)
  }

  const errorMessage = actionError ?? storeError

  const paperList = selectedPaper ? (
    <ResearchLibraryPaperList
      papers={papers}
      highlightCounts={highlightCounts}
      selectedPaperId={selectedPaper.id}
      serverReachable={serverReachable}
      onSelect={openPaper}
      onEdit={(paperId) => {
        setSelectedPaperId(paperId)
        setMode('edit')
      }}
    />
  ) : null
  return (
    <section
      ref={root}
      className="relative flex min-h-0 flex-1 flex-col bg-background text-foreground"
      aria-label={translate('research.library.page.label', 'Research library')}
      {...dropProps}
    >
      <ResearchPageHeader
        title={translate('research.navigation.library', 'Library')}
        context={
          document && papers.length
            ? [
                translate('research.library.page.paperCount', '{{count}} papers', {
                  count: papers.length,
                  defaultValue_one: '{{count}} paper'
                }),
                unread
                  ? translate('research.library.page.unreadCount', '{{count}} unread', {
                      count: unread
                    })
                  : null
              ]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        actions={
          document ? (
            <ResearchLibraryAddActions
              compact={panel !== null}
              canImportFiles={canImportFiles}
              importingBibliography={importingBibliography}
              bibliographyProgress={bibliographyProgress}
              shownCount={shownPapers.length}
              onManual={() => setMode('new')}
              onImportBibliography={() => void importBibliography()}
              onImportPdf={() => void importPdf()}
              onAdd={() => openAddWith(undefined)}
              onCopyBibtex={copyShownBibtex}
              onSaveBibtex={saveShownBibtex}
            />
          ) : null
        }
      />
      {errorMessage ? (
        <p role="alert" className="border-b border-border px-6 py-2 text-xs text-destructive">
          {errorMessage}
        </p>
      ) : null}
      {!document && loading ? (
        <ResearchLibraryLoading />
      ) : !document ? (
        <ResearchPageBody>
          <ResearchEmptyState
            icon={BookOpen}
            title={translate('research.navigation.library', 'Library')}
          >
            {translate('research.library.page.unavailable', 'The library is unavailable.')}
          </ResearchEmptyState>
        </ResearchPageBody>
      ) : mode !== 'read' ? (
        <div className="flex min-h-0 flex-1">
          <ResearchLibraryPaperForm
            key={mode === 'edit' ? selectedPaper?.id : 'new'}
            scope={scope}
            paper={mode === 'edit' ? selectedPaper : null}
            saving={saving}
            onSave={savePaper}
            onCancel={() => setMode('read')}
          />
        </div>
      ) : selectedPaper && panel && listOpen ? (
        // Why the list alone: a hub panel is too narrow for list, reader and details side by side.
        <div className="flex min-h-0 min-w-0 flex-1">{paperList}</div>
      ) : selectedPaper ? (
        <ResearchLibrarySplitLayout
          listOpen={listOpen}
          list={paperList}
          reader={
            <ResearchLibraryReader
              paper={selectedPaper}
              highlights={selectedHighlights}
              navigation={navigation}
              paperListOpen={listOpen}
              onTogglePaperList={() => setListOpen((value) => !value)}
              serverReachable={serverReachable}
              onSelectionAction={handleSelection}
              onAttachPdf={canImportFiles ? () => attachPdf(selectedPaper) : null}
              onEdit={() => setMode('edit')}
            />
          }
          panel={
            <ResearchLibraryPaperPanel
              scope={scope}
              paper={selectedPaper}
              highlights={selectedHighlights}
              tab={panelTab}
              language={language}
              onTabChange={setPanelTab}
              onLanguageChange={setLanguage}
              onNavigate={(highlight) =>
                setNavigation({
                  pageNumber: highlight.pageNumber,
                  top: highlight.rects[0]?.y,
                  requestId: Date.now()
                })
              }
              onRequest={(request) => sendRequest(selectedPaper, request)}
              onEdit={() => setMode('edit')}
              onRemoved={() => setSelectedPaperId(null)}
            />
          }
        />
      ) : (
        <ResearchLibraryEmptyPapers
          canImportFiles={canImportFiles}
          onAdd={() => openAddWith(undefined)}
          onImportPdf={() => void importPdf()}
        />
      )}
      {dropping ? <ResearchLibraryDropHint /> : null}
      <ResearchLibraryAddDialog
        scope={scope}
        open={addOpen}
        initialReference={pastedReference}
        onOpenChange={(next) => {
          setAddOpen(next)
          if (!next) {
            clearPastedReference()
          }
        }}
        onOpenPaper={openPaper}
      />
    </section>
  )
}

export function ResearchLibraryPage(): React.JSX.Element {
  const context = useAppStore(useShallow(selectResearchWorkspaceContext))
  const storeError = useResearchLibrary((state) => state.error)
  useEffect(() => {
    void useResearchLibrary.getState().load()
  }, [])
  const { hostId, workspaceId, workspacePath } = context
  const scope = useMemo(
    () => (hostId && workspaceId && workspacePath ? { hostId, workspaceId, workspacePath } : null),
    [hostId, workspaceId, workspacePath]
  )
  if (!scope) {
    return (
      <section
        className="flex min-h-0 flex-1 flex-col bg-background text-foreground"
        aria-label={translate('research.library.page.label', 'Research library')}
      >
        <ResearchPageHeader title={translate('research.navigation.library', 'Library')} />
        <ResearchPageBody>
          <ResearchEmptyState
            icon={BookOpen}
            title={translate('research.hub.noProject', 'No project open')}
          >
            {storeError ??
              translate('research.library.page.noProject', 'Open a project to see its papers.')}
          </ResearchEmptyState>
        </ResearchPageBody>
      </section>
    )
  }
  return <ResearchLibraryWorkspace key={libraryScopeKey(scope)} scope={scope} />
}
