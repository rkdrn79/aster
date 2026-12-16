/* oxlint-disable react-doctor/no-adjust-state-on-prop-change -- Why: the PDF reader refreshes bytes after a selected manuscript or build changes. */
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { FilePenLine } from 'lucide-react'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { Button } from '@/components/ui/button'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { basename } from '@/lib/path'
import type { PdfNavigationRequest } from '@/components/editor/pdf-navigation'
import type { PdfPagePoint } from '@/components/editor/pdf-page-point'
import type { PdfTextSelection } from '@/components/editor/pdf-text-selection'
import { useAppStore } from '@/store'
import { useResearchPanelHost } from './research-panel-host'
import { useWritingPdfSynctex, type WritingPdfSourceLookup } from './research-writing-pdf-synctex'
import { ResearchWritingBuildBanners } from './ResearchWritingBuildBanners'
import { ResearchWritingPdfBar } from './ResearchWritingPdfBar'
import { ResearchWritingPdfContextMenu } from './ResearchWritingPdfMenu'
import { resolveManuscriptFile, type ManuscriptFile } from './research-writing-source'
import { openManuscriptPdf, type ManuscriptPdfSource } from './research-pdf-file'
import { downloadProjectFile, runDownloadWithToast } from './research-figure-download'
import { askWritingAgentToFixBuild } from './research-writing-build-fix'
import { ResearchWritingPdfReviseComposer } from './research-writing-pdf-revise-composer'
import { useWritingCompile } from './research-writing-compile'
import { compileLogProblems } from './research-writing-compile-log'
import { ResearchWritingCompileLogDialog } from './ResearchWritingCompileLog'
import { useResearchWritingCompileKey } from './use-research-writing-compile-key'

const PdfViewer = lazy(() => import('@/components/editor/PdfViewer'))

export function ResearchWritingPdfPane({
  experiment,
  projectOnly = false,
  rootFile,
  sourceCandidate,
  visible,
  onSourceJump,
  onOpenSource,
  onAgentAsked,
  sourceLookup = null
}: {
  experiment: ExperimentRecord
  /** A project without Experiments: compiled by path, its SyncTeX keyed by the workspace. */
  projectOnly?: boolean
  rootFile: ManuscriptFile
  sourceCandidate?: ManuscriptFile | null
  visible: boolean
  /** SyncTeX reverse search: a double-click asks to show this TeX file and line. */
  onSourceJump?: (relativePath: string, line: number) => void
  /** Opens a TeX file at a line, e.g. from a build error. */
  onOpenSource?: (relativePath: string, line: number) => void
  /** A request went to the Writing agent: show its chat. */
  onAgentAsked?: () => void
  /** SyncTeX forward search: scroll to and flash where this TeX line was typeset. */
  sourceLookup?: WritingPdfSourceLookup | null
}): React.JSX.Element {
  const manuscript = experiment.manuscript
  const panelHost = useResearchPanelHost()
  const { hostId, workspaceId, workspacePath } = experiment
  const manuscriptSourcePath = manuscript?.sourcePath
  const manuscriptPdfPath = manuscript?.pdfPath
  const [pdfLoading, setPdfLoading] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [pdf, setPdf] = useState<ManuscriptPdfSource | null>(null)
  const [pdfRefreshKey, setPdfRefreshKey] = useState(0)
  const [compiledPdfPath, setCompiledPdfPath] = useState<string | null>(null)
  const [lastBuiltAt, setLastBuiltAt] = useState<string | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [pdfSelection, setPdfSelection] = useState<PdfTextSelection | null>(null)
  const [revisionSelection, setRevisionSelection] = useState<PdfTextSelection | null>(null)
  const [navigation, setNavigation] = useState<PdfNavigationRequest | null>(null)
  // Where the last right-click landed on a page, for "Show in TeX source".
  const [contextPoint, setContextPoint] = useState<PdfPagePoint | null>(null)
  const pdfReadGeneration = useRef(0)
  const dirtyTeXFiles = useAppStore(
    (state) =>
      state.openFiles.filter(
        (file) =>
          file.worktreeId === experiment.workspaceId &&
          file.relativePath.toLowerCase().endsWith('.tex') &&
          file.isDirty
      ).length
  )
  const build = useWritingCompile({
    record: experiment,
    projectOnly,
    rootFile,
    dirtyTeXFiles,
    onBuilt: (file, builtAt) => {
      setCompiledPdfPath(file.relativePath)
      setLastBuiltAt(builtAt)
      setPdfRefreshKey((value) => value + 1)
    }
  })
  const compiling = build.compiling
  const paneRef = useRef<HTMLDivElement>(null)
  useResearchWritingCompileKey(paneRef, () => void build.compile())
  const pdfFile = useMemo(() => {
    if (!manuscriptSourcePath) {
      return null
    }
    try {
      const path =
        compiledPdfPath ?? manuscriptPdfPath ?? manuscriptSourcePath.replace(/\.tex$/i, '.pdf')
      return resolveManuscriptFile({ workspacePath }, path, '.pdf')
    } catch {
      return null
    }
  }, [workspacePath, manuscriptSourcePath, manuscriptPdfPath, compiledPdfPath])
  const synctex = useWritingPdfSynctex({
    record: experiment,
    projectOnly,
    pdfPath: pdfFile?.relativePath ?? null,
    mainSourcePath: rootFile.relativePath,
    sourceLookup,
    onNavigate: setNavigation
  })
  const synctexAvailable = synctex.available

  useEffect(() => {
    setCompiledPdfPath(null)
    setLastBuiltAt(null)
  }, [manuscriptSourcePath])

  useEffect(() => {
    setPdfSelection(null)
    setRevisionSelection(null)
    // Why: a remounted viewer would replay the last forward search on a different build.
    setNavigation(null)
  }, [pdfFile?.absolutePath, pdfRefreshKey])

  useEffect(() => {
    const generation = ++pdfReadGeneration.current
    if (!pdfFile) {
      setPdf(null)
      return
    }
    setPdfLoading(true)
    setPdfError(null)
    let opened: ManuscriptPdfSource | null = null
    // Why no forced re-read after a build: the open compares size and change times, so an
    // unchanged PDF comes from the cache and a rebuilt one is read again.
    void openManuscriptPdf({ hostId, workspaceId, workspacePath }, pdfFile).then(
      (result) => {
        if (generation !== pdfReadGeneration.current) {
          result.release()
          return
        }
        opened = result
        setPdf(result)
        setPdfLoading(false)
      },
      (cause) => {
        if (generation !== pdfReadGeneration.current) {
          return
        }
        setPdf(null)
        setPdfError(String(cause))
        setPdfLoading(false)
      }
    )
    return () => {
      pdfReadGeneration.current += 1
      opened?.release()
    }
  }, [hostId, workspaceId, workspacePath, pdfFile, pdfRefreshKey])

  async function jumpToSource(point: PdfPagePoint): Promise<void> {
    const result = onSourceJump ? await synctex.findSource(point) : null
    if (!onSourceJump || !result) {
      return
    }
    // A double-click also selects a word; drop it so the Revise prompt does not pop up.
    window.getSelection()?.removeAllRanges()
    setPdfSelection(null)
    onSourceJump(result.sourcePath, result.line)
  }

  async function downloadPdf(): Promise<void> {
    if (!pdf || !pdfFile || pdfLoading || compiling || downloading) {
      return
    }
    setDownloading(true)
    // Why a file copy and not the open viewer's bytes: main copies a local file, or reads a
    // server's in parallel blocks, so a large PDF never crosses the page as base64.
    await runDownloadWithToast(() =>
      downloadProjectFile(
        { hostId, workspaceId, workspacePath },
        pdfFile.relativePath,
        basename(pdfFile.relativePath)
      )
    )
    setDownloading(false)
  }

  const owner = { hostId, workspaceId, workspacePath }
  const problems = useMemo(
    () => compileLogProblems(build.log, rootFile.relativePath),
    [build.log, rootFile.relativePath]
  )
  const headingHint = `${translate('research.writing.pdf.selectHint', 'Select PDF text to Revise')}${
    synctexAvailable
      ? `. ${translate(
          'research.writing.pdf.jumpHint',
          'Double-click a spot to jump to its line in the TeX source'
        )}`
      : ''
  }`

  async function askAgentToFixBuild(
    found: Parameters<typeof askWritingAgentToFixBuild>[1]
  ): Promise<string | null> {
    const failureText = await askWritingAgentToFixBuild(experiment, found, build.log)
    if (!failureText) {
      onAgentAsked?.()
    }
    return failureText
  }

  const inPanel = panelHost !== null
  const pdfTitle = `${pdfFile?.relativePath ?? translate('research.writing.pdf.none', 'No PDF selected')}${
    lastBuiltAt
      ? ` · ${translate('research.writing.pdf.builtAt', 'built {{time}}', {
          time: new Date(lastBuiltAt).toLocaleTimeString(getIntlLocale())
        })}`
      : ''
  }`
  const downloadLabel = downloading
    ? translate('research.writing.pdf.saving', 'Saving…')
    : translate('research.writing.pdf.download', 'Download PDF')
  return (
    <div
      ref={paneRef}
      className="research-pane-in min-h-0 min-w-0 flex-col"
      style={{ display: visible ? 'flex' : 'none' }}
    >
      <ResearchWritingPdfBar
        inPanel={inPanel}
        visible={visible}
        fileName={pdfFile?.relativePath.split('/').at(-1) ?? null}
        title={pdfTitle}
        headingHint={headingHint}
        downloadLabel={downloadLabel}
        downloadDisabled={!pdf || !pdfFile || pdfLoading || compiling || downloading}
        refreshDisabled={pdfLoading}
        compiling={compiling}
        onDownload={() => void downloadPdf()}
        onRefresh={() => setPdfRefreshKey((value) => value + 1)}
        onCompile={() => void build.compile()}
      />
      <ResearchWritingBuildBanners
        build={build}
        problems={problems}
        hasPdf={pdf !== null}
        dirtyTeXFiles={dirtyTeXFiles}
        onViewLog={() => setLogOpen(true)}
        onOpenSource={onOpenSource}
      />
      <ResearchWritingCompileLogDialog
        open={logOpen}
        onOpenChange={setLogOpen}
        log={build.log}
        compiling={compiling}
        error={build.error}
        mainSourcePath={rootFile.relativePath}
        onOpenSource={onOpenSource}
        onAskAgent={askAgentToFixBuild}
      />
      <div className="relative min-h-0 flex-1">
        {pdf && pdfFile ? (
          <ResearchWritingPdfContextMenu
            owner={owner}
            pdfPath={pdfFile.relativePath}
            contextPoint={contextPoint}
            selectedText={pdfSelection?.text ?? null}
            canJump={Boolean(onSourceJump && synctexAvailable)}
            busy={pdfLoading || compiling || downloading}
            compiling={compiling}
            onJump={(point) => void jumpToSource(point)}
            onDownload={() => void downloadPdf()}
            onCompile={() => void build.compile()}
          >
            <Suspense
              fallback={
                <p className="p-4 text-xs text-muted-foreground">
                  {translate('research.writing.pdf.loadingViewer', 'Loading PDF viewer…')}
                </p>
              }
            >
              <PdfViewer
                source={pdf}
                filePath={pdfFile.absolutePath}
                preferenceKey={`${experiment.workspaceId}:${pdfFile.relativePath}`}
                scrollCacheKey={`${experiment.workspaceId}:${pdfFile.relativePath}`}
                onTextSelection={setPdfSelection}
                navigation={navigation}
                onPageDoubleClick={
                  onSourceJump && synctexAvailable ? (point) => void jumpToSource(point) : undefined
                }
                onPageContextMenu={setContextPoint}
              />
            </Suspense>
          </ResearchWritingPdfContextMenu>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
            <FilePenLine className="size-6 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">
              {pdfLoading
                ? translate('research.writing.pdf.loading', 'Loading compiled PDF…')
                : translate('research.writing.pdf.noneYet', 'No compiled PDF yet')}
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              {pdfError && !/(ENOENT|no such file)/i.test(pdfError)
                ? pdfError
                : translate(
                    'research.writing.pdf.compileToSee',
                    'Compile {{file}} to see it here.',
                    {
                      file: basename(rootFile.relativePath)
                    }
                  )}
            </p>
            {!pdfLoading ? (
              <Button size="sm" disabled={compiling} onClick={() => void build.compile()}>
                {compiling
                  ? translate('research.writing.pdf.compiling', 'Compiling…')
                  : translate('research.writing.pdf.compilePdf', 'Compile PDF')}
              </Button>
            ) : null}
          </div>
        )}
        {pdfSelection && !revisionSelection && pdfFile ? (
          <Button
            type="button"
            size="sm"
            className="fixed z-[90]"
            style={{
              left: Math.max(12, Math.min(pdfSelection.anchor.x, window.innerWidth - 100)),
              top: Math.max(12, Math.min(pdfSelection.anchor.y + 8, window.innerHeight - 44))
            }}
            onClick={() => {
              setRevisionSelection(pdfSelection)
              setPdfSelection(null)
            }}
          >
            {translate('research.writing.pdf.revise', 'Revise')}
          </Button>
        ) : null}
        {revisionSelection && pdfFile ? (
          <ResearchWritingPdfReviseComposer
            experiment={experiment}
            projectOnly={projectOnly}
            source={{
              workspaceId: experiment.workspaceId,
              workspacePath: experiment.workspacePath,
              pdfFile,
              mainTeXFile: rootFile,
              currentTeXFile: sourceCandidate
            }}
            selection={revisionSelection}
            onClose={() => setRevisionSelection(null)}
          />
        ) : null}
      </div>
    </div>
  )
}
