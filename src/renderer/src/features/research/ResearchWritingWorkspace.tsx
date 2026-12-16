/* oxlint-disable react-doctor/no-adjust-state-on-prop-change -- Why: editor tab ownership and manuscript bytes resolve through the existing workspace/runtime services after the selected source changes. */
import './research-pane-motion.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { translate } from '@/i18n/i18n'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { useResearchRecords } from './research-records-store'
import { ResearchWritingFileForm } from './research-writing-file-form'
import { openManuscriptForWriting } from './research-writing-open-editor'
import { ResearchWritingAgentPane } from './ResearchWritingAgentPane'
import { ResearchWritingPdfPane } from './ResearchWritingPdfPane'
import {
  ResearchWritingPaneSwitch,
  ResearchWritingPaneTabs,
  ResearchWritingPanelToggles
} from './ResearchWritingPanelToggles'
import { ResearchPageHeader } from './ResearchPageLayout'
import { ResearchWritingSetup } from './ResearchWritingSetup'
import { ResearchWritingSourcePane } from './ResearchWritingSourcePane'
import { buildManuscriptOptions } from './research-writing-manuscript-options'
import { ResearchWritingSplitLayout, type WritingPane } from './ResearchWritingSplitLayout'
import {
  readWritingPaneOrder,
  readWritingPaneVisibility,
  saveWritingPaneOrder,
  saveWritingPaneVisibility,
  swapWritingPaneOrder,
  toggleWritingPaneVisibility,
  type WritingPaneIndex
} from './research-writing-pane-ratios'
import { usePublishResearchPanelSubject, useResearchPanelMenuItems } from './research-panel-host'
import { ResearchMenuItemsDropdown } from './ResearchPanelToolbar'
import { useWritingPanelMode, useWritingWindowWide } from './research-writing-panel-mode'
import {
  createProjectManuscript,
  readCatalogManuscript,
  saveProjectManuscript,
  type WritingProjectScope
} from './research-writing-project'
import { resolveManuscriptFile } from './research-writing-source'
import { useManuscriptPresence } from './useWritingManuscriptPresence'
import { useWritingSynctexNavigation } from './research-writing-synctex-navigation'
import { writingSynctexOwner } from './research-writing-pdf-synctex'
import { useWritingSourceExternalRefresh } from './useWritingSourceExternalRefresh'
import { useWritingAgentFocus } from './useWritingAgentFocus'
import { ResearchWritingClaimsSplit } from './ResearchWritingClaimsSplit'
import { useWritingDrawers } from './research-writing-drawers'

/** The project's manuscript: TeX source, compiled PDF, and Writing chat, side by side. */
export function ResearchWritingWorkspace({
  record,
  scope,
  projectOnly,
  onManuscriptChanged
}: {
  /** The project's Writing owner, or a stand-in for a project without Experiments. */
  record: ExperimentRecord
  scope: WritingProjectScope
  projectOnly: boolean
  onManuscriptChanged?: () => void
}): React.JSX.Element {
  const manuscript = record.manuscript
  const [sourcePath, setSourcePath] = useState(manuscript?.sourcePath ?? '')
  const [formOpen, setFormOpen] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [choosing, setChoosing] = useState<'source' | null>(null)
  const [busy, setBusy] = useState<'catalog' | 'create' | 'save' | null>(null)
  const [presenceKey, setPresenceKey] = useState(0)
  const [wordCount, setWordCount] = useState<{ words: number; file: string } | null>(null)
  const [selectedTexPath, setSelectedTexPath] = useState(manuscript?.sourcePath ?? '')
  const [editorBinding, setEditorBinding] = useState<{ fileId: string; tabId: string } | null>(null)
  const [activePane, setActivePane] = useState<WritingPane>('source')
  const [savedPanes, setVisiblePanes] = useState(() => readWritingPaneVisibility(record.id))
  const [paneOrder, setPaneOrder] = useState(() => readWritingPaneOrder(record.id))
  useWritingAgentFocus(record, setActivePane, setVisiblePanes)
  const windowWide = useWritingWindowWide()
  const { panel, visiblePanes, wideLayout, shownPane, measurePanel, togglePanelPane } =
    useWritingPanelMode(windowWide, savedPanes, activePane, setSelectedTexPath)
  const openKey = useRef<string | null>(null)
  const recordsError = useResearchRecords((state) => state.error)
  const presence = useManuscriptPresence(record, manuscript?.sourcePath ?? null, presenceKey)
  const rootFile = useMemo(() => {
    if (!manuscript || presence !== 'present') {
      return null
    }
    try {
      return resolveManuscriptFile(record, manuscript.sourcePath, '.tex')
    } catch {
      return null
    }
  }, [record, manuscript, presence])
  const sourceFile = useMemo(() => {
    if (!manuscript || !rootFile) {
      return null
    }
    try {
      return resolveManuscriptFile(record, selectedTexPath || manuscript.sourcePath, '.tex')
    } catch {
      return null
    }
  }, [record, manuscript, rootFile, selectedTexPath])
  useEffect(() => {
    setSelectedTexPath(manuscript?.sourcePath ?? '')
    setSourcePath(manuscript?.sourcePath ?? '')
  }, [manuscript?.sourcePath])

  useEffect(() => {
    if (!sourceFile) {
      setEditorBinding(null)
      openKey.current = null
      return
    }
    const key = `${record.hostId}:${record.workspaceId}:${sourceFile.absolutePath}`
    if (openKey.current === key) {
      return
    }
    openKey.current = key
    const result = openManuscriptForWriting(record, sourceFile)
    if ('error' in result) {
      setFormError(result.error)
      setEditorBinding(null)
      openKey.current = null
    } else {
      setEditorBinding(result)
      setFormError(null)
    }
  }, [record, sourceFile])
  useWritingSourceExternalRefresh(
    record,
    sourceFile,
    editorBinding?.fileId ?? null,
    wideLayout ? visiblePanes[1] : shownPane === 'source'
  )

  usePublishResearchPanelSubject(
    sourceFile ? `manuscript ${sourceFile.relativePath}` : manuscript ? 'manuscript' : null
  )

  function showPane(pane: WritingPane): void {
    const index = pane === 'agent' ? 0 : pane === 'source' ? 1 : 2
    if (!wideLayout) {
      setActivePane(pane)
    } else if (!visiblePanes[index]) {
      togglePane(index)
    }
  }

  const synctex = useWritingSynctexNavigation({
    experiment: record,
    showPane,
    selectTexFile: setSelectedTexPath
  })
  const synctexAvailable = writingSynctexOwner(record, projectOnly) !== null
  const drawers = useWritingDrawers({
    record,
    projectOnly,
    onOpenSource: synctex.jumpToSource,
    showAgent: () => showPane('agent')
  })

  function togglePane(index: 0 | 1 | 2): void {
    if (togglePanelPane(index)) {
      return
    }
    const next = toggleWritingPaneVisibility(visiblePanes, index)
    if (next === visiblePanes) {
      return
    }
    setVisiblePanes(next)
    saveWritingPaneVisibility(record.id, next)
  }

  function reorderPanes(first: WritingPaneIndex, second: WritingPaneIndex): void {
    const next = swapWritingPaneOrder(paneOrder, first, second)
    if (next === paneOrder) {
      return
    }
    setPaneOrder(next)
    saveWritingPaneOrder(record.id, next)
  }

  async function chooseSource(): Promise<void> {
    if (record.hostId !== 'local' || choosing) {
      return
    }
    setChoosing('source')
    setFormError(null)
    try {
      const picked = await window.api.shell.pickAttachment()
      if (picked) {
        setSourcePath(resolveManuscriptFile(record, picked, '.tex').relativePath)
      }
    } catch (cause) {
      setFormError(String(cause))
    } finally {
      setChoosing(null)
    }
  }

  async function runManuscriptChange(
    kind: 'create' | 'save',
    change: () => Promise<string>
  ): Promise<void> {
    if (busy) {
      return
    }
    setBusy(kind)
    setFormError(null)
    try {
      const path = await change()
      setFormOpen(false)
      setSelectedTexPath(path)
      setPresenceKey((value) => value + 1)
      onManuscriptChanged?.()
    } catch (cause) {
      setFormError(
        `${
          kind === 'create'
            ? translate('research.writing.workspace.notCreated', 'The manuscript was not created.')
            : translate(
                'research.writing.workspace.notSaved',
                'Manuscript settings were not saved.'
              )
        } ${String(cause)}`
      )
    } finally {
      setBusy(null)
    }
  }

  async function loadProjectCatalog(): Promise<void> {
    if (busy) {
      return
    }
    setBusy('catalog')
    setFormError(null)
    const catalogManuscript = await readCatalogManuscript(scope)
    setBusy(null)
    if (catalogManuscript) {
      setSourcePath(catalogManuscript.sourcePath)
    } else {
      setFormError(
        translate(
          'research.writing.workspace.noCatalog',
          'This project has no catalog naming its main file.'
        )
      )
    }
    setFormOpen(true)
  }

  const needsSetup = !manuscript || presence === 'missing' || (presence === 'present' && !rootFile)
  // Why in the tab's menu: inside a panel the options leave the tab bar to the everyday controls.
  const manuscriptOptions = buildManuscriptOptions({
    record,
    mainFile: sourceFile ? (rootFile?.relativePath ?? sourceFile.relativePath) : null,
    wordCount,
    busy,
    onEditMainFile: () => setFormOpen(true),
    onCheck: drawers.openCheck,
    onClaims: drawers.openClaims,
    onUseCatalog: () => void loadProjectCatalog()
  })
  useResearchPanelMenuItems(manuscriptOptions)
  return (
    <section
      ref={panel ? measurePanel : undefined}
      data-research-writing=""
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground"
      aria-label={translate('research.writing.aria', 'Research writing')}
    >
      <ResearchPageHeader
        title="Writing"
        context={rootFile?.relativePath}
        actions={
          <>
            {sourceFile ? drawers.chips : null}
            {sourceFile && panel && !wideLayout ? (
              <ResearchWritingPaneSwitch
                order={paneOrder}
                activePane={shownPane}
                onSelect={setActivePane}
              />
            ) : null}
            {sourceFile && (
              <ResearchWritingPanelToggles
                wide={wideLayout}
                withoutAgent={panel !== null}
                visiblePanes={visiblePanes}
                order={paneOrder}
                onToggle={togglePane}
                onReorder={reorderPanes}
              />
            )}
            {panel ? null : (
              <ResearchMenuItemsDropdown
                label={translate('research.writing.workspace.options', 'Manuscript options')}
                items={manuscriptOptions}
              />
            )}
          </>
        }
      />
      {formOpen && (
        <div className="shrink-0 border-b border-border p-3">
          <ResearchWritingFileForm
            sourcePath={sourcePath}
            hostId={record.hostId}
            choosing={choosing}
            saving={busy === 'save'}
            hasManuscript={Boolean(manuscript)}
            formError={formError}
            recordsError={recordsError}
            onSourcePathChange={setSourcePath}
            onChoose={() => void chooseSource()}
            onSave={() =>
              void runManuscriptChange('save', () =>
                saveProjectManuscript(scope, sourcePath, !projectOnly)
              )
            }
            onCancel={() => setFormOpen(false)}
          />
        </div>
      )}
      {!formOpen && formError && !needsSetup && (
        <p
          role="alert"
          className="shrink-0 border-b border-border px-4 py-2 text-xs text-destructive"
        >
          {formError}
        </p>
      )}
      {sourceFile ? (
        <ResearchWritingClaimsSplit
          wide={wideLayout}
          visiblePanes={visiblePanes}
          panes={
            <>
              {panel ? null : (
                <ResearchWritingPaneTabs
                  wide={wideLayout}
                  withoutAgent={false}
                  order={paneOrder}
                  activePane={shownPane}
                  onSelect={setActivePane}
                />
              )}
              <ResearchWritingSplitLayout
                experimentId={record.id}
                wide={wideLayout}
                activePane={shownPane}
                visiblePanes={visiblePanes}
                order={paneOrder}
                agent={
                  panel ? null : (
                    <ResearchWritingAgentPane
                      experiment={record}
                      visible={wideLayout ? visiblePanes[0] : activePane === 'agent'}
                      onOpenCheck={drawers.openCheck}
                    />
                  )
                }
                source={
                  <ResearchWritingSourcePane
                    experiment={record}
                    sourceFile={sourceFile}
                    rootFile={rootFile}
                    editorBinding={editorBinding}
                    onSelectFile={setSelectedTexPath}
                    onShowInPdf={synctexAvailable ? synctex.showInPdf : undefined}
                    onWordCount={setWordCount}
                    visible={wideLayout ? visiblePanes[1] : shownPane === 'source'}
                  />
                }
                reader={
                  rootFile ? (
                    <ResearchWritingPdfPane
                      experiment={record}
                      projectOnly={projectOnly}
                      rootFile={rootFile}
                      sourceCandidate={sourceFile}
                      onSourceJump={synctexAvailable ? synctex.jumpToSource : undefined}
                      onOpenSource={synctex.jumpToSource}
                      onAgentAsked={() => showPane('agent')}
                      sourceLookup={synctexAvailable ? synctex.pdfLookup : null}
                      visible={wideLayout ? visiblePanes[2] : shownPane === 'reader'}
                    />
                  ) : null
                }
              />
            </>
          }
          drawer={drawers.drawer}
        />
      ) : needsSetup && !formOpen ? (
        <ResearchWritingSetup
          missingPath={manuscript && presence === 'missing' ? manuscript.sourcePath : null}
          canCreate={record.hostId === 'local' && Boolean(window.api.researchProjectLayout)}
          creating={busy === 'create'}
          error={formError}
          onCreate={() => void runManuscriptChange('create', () => createProjectManuscript(scope))}
          onChoose={() => setFormOpen(true)}
        />
      ) : null}
    </section>
  )
}
