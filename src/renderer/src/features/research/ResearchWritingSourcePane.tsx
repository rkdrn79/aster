import { useEffect, useState } from 'react'
import { translate } from '@/i18n/i18n'
import { FolderTree, LocateFixed } from 'lucide-react'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import EditorPanel from '@/components/editor/EditorPanel'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store'
import { useResearchPanelHost } from './research-panel-host'
import { ResearchPanelToolbar, ResearchToolbarIconButton } from './ResearchPanelToolbar'
import { ResearchWritingFileExplorer } from './ResearchWritingFileExplorer'
import { ResearchWritingOutline } from './ResearchWritingOutline'
import { useWritingOutline } from './use-writing-outline'
import { ResearchWritingFileTreeSplit } from './ResearchWritingFileTreeSplit'
import { writingFileRoot } from './research-writing-file-tree'
import {
  readWritingFilesOpen,
  saveWritingFilesOpen,
  useWritingFilesWorthShowing
} from './research-writing-files-visibility'
import type { ManuscriptFile } from './research-writing-source'

type Props = {
  experiment: ExperimentRecord
  sourceFile: ManuscriptFile
  rootFile: ManuscriptFile | null
  editorBinding: { fileId: string; tabId: string } | null
  onSelectFile: (relativePath: string) => void
  /** SyncTeX forward search from the editor's cursor line. */
  onShowInPdf?: (relativePath: string, line: number) => void
  /** The file's word count, for the panel's menu; null while it is unknown. */
  onWordCount?: (summary: { words: number; file: string } | null) => void
  visible: boolean
}

export function ResearchWritingSourcePane({
  experiment,
  sourceFile,
  rootFile,
  editorBinding,
  onSelectFile,
  onShowInPdf,
  onWordCount,
  visible
}: Props): React.JSX.Element {
  const mainSourcePath = rootFile?.relativePath ?? sourceFile.relativePath
  const [chosenFilesOpen, setChosenFilesOpen] = useState(() => readWritingFilesOpen(experiment.id))
  const filesWorthShowing = useWritingFilesWorthShowing(experiment, writingFileRoot(mainSourcePath))
  const outline = useWritingOutline(experiment, sourceFile, editorBinding?.fileId ?? null, visible)
  const sections = outline.outline?.items.filter((item) => item.kind === 'heading').length ?? 0
  // Until the user picks, open the column when there is more than one file to choose from, or the
  // paper has enough sections for the outline to help.
  const filesOpen = chosenFilesOpen ?? (sections >= 3 ? true : filesWorthShowing) ?? false
  const words = outline.outline?.words ?? null
  const sourceName = sourceFile.relativePath
  useEffect(() => {
    onWordCount?.(words === null ? null : { words, file: sourceName })
    return () => onWordCount?.(null)
  }, [onWordCount, words, sourceName])
  const cursorLine = useAppStore((state) =>
    editorBinding ? state.editorCursorLine[editorBinding.fileId] : undefined
  )
  const editorTabId = useAppStore((state) =>
    editorBinding
      ? state.unifiedTabsByWorktree[experiment.workspaceId]?.find(
          (tab) => tab.contentType === 'editor' && tab.entityId === editorBinding.fileId
        )?.id
      : undefined
  )

  const inPanel = useResearchPanelHost() !== null
  // Why state: the editor portals its view toggle and menu into this node once it exists.
  const [editorTools, setEditorTools] = useState<HTMLSpanElement | null>(null)
  const toggleFiles = (): void => {
    saveWritingFilesOpen(experiment.id, !filesOpen)
    setChosenFilesOpen(!filesOpen)
  }
  const cursorToPdfLabel = translate('research.writing.cursorToPdf', 'Show cursor line in PDF')
  const filesLabel = filesOpen
    ? translate('research.writing.sideHide', 'Hide files and outline')
    : translate('research.writing.sideShow', 'Show files and outline')
  const showInPdf =
    onShowInPdf && editorBinding
      ? () =>
          onShowInPdf(
            sourceFile.relativePath,
            useAppStore.getState().editorCursorLine[editorBinding.fileId] ?? 1
          )
      : null

  const goToLine = (line: number): void =>
    useAppStore.getState().setPendingEditorReveal({
      filePath: sourceFile.absolutePath,
      line,
      column: 1,
      matchLength: 0
    })
  return (
    // Why the class: its fade replays each time the pane is shown again.
    <div
      className="research-pane-in min-h-0 min-w-0 flex-col"
      style={{ display: visible ? 'flex' : 'none' }}
    >
      {inPanel ? (
        // Why in the tab bar: in a panel the TeX text starts right under the tabs.
        visible ? (
          <ResearchPanelToolbar order={0}>
            <span ref={setEditorTools} className="flex items-center" />
            {showInPdf ? (
              <ResearchToolbarIconButton
                icon={LocateFixed}
                label={cursorToPdfLabel}
                onClick={showInPdf}
              />
            ) : null}
            <ResearchToolbarIconButton
              icon={FolderTree}
              label={filesLabel}
              pressed={filesOpen}
              onClick={toggleFiles}
            />
          </ResearchPanelToolbar>
        ) : null
      ) : (
        <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="shrink-0 text-[13px] font-medium">TeX</h2>
            <span
              className="truncate font-mono text-2xs text-muted-foreground"
              title={sourceFile.absolutePath}
            >
              {sourceFile.relativePath}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {/* Why here: the editor's own path row would repeat the path above. */}
            <span ref={setEditorTools} className="flex items-center" />
            {showInPdf ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={cursorToPdfLabel}
                title={cursorToPdfLabel}
                onClick={showInPdf}
              >
                <LocateFixed aria-hidden />
              </Button>
            ) : null}
            <Button
              size="xs"
              variant={filesOpen ? 'secondary' : 'ghost'}
              aria-pressed={filesOpen}
              title={filesLabel}
              onClick={toggleFiles}
            >
              {translate('research.writing.filesButton', 'Files')}
            </Button>
          </div>
        </div>
      )}
      <ResearchWritingFileTreeSplit
        experimentId={experiment.id}
        filesOpen={filesOpen}
        fileTree={
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex max-h-[45%] min-h-0 shrink-0 flex-col">
              <ResearchWritingFileExplorer
                experiment={experiment}
                mainSourcePath={mainSourcePath}
                activeSourcePath={sourceFile.relativePath}
                onSelectFile={onSelectFile}
              />
            </div>
            <ResearchWritingOutline
              state={outline}
              fileLabel={sourceFile.relativePath}
              mainSourcePath={mainSourcePath}
              cursorLine={cursorLine}
              onGoToLine={goToLine}
              onSelectFile={onSelectFile}
              onShowInPdf={
                onShowInPdf ? (line) => onShowInPdf(sourceFile.relativePath, line) : undefined
              }
            />
          </div>
        }
        editor={
          editorBinding ? (
            <EditorPanel
              activeFileId={editorBinding.fileId}
              activeViewStateId={editorTabId ?? editorBinding.tabId}
              isVisible
              isCmdSaveOwner
              markdownAnnotationsEnabled={false}
              inlineHeader
              headerSlot={editorTools}
            />
          ) : (
            <p role="alert" className="p-4 text-sm text-muted-foreground">
              {translate('research.writing.openingEditor', 'Opening editor…')}
            </p>
          )
        }
      />
    </div>
  )
}
