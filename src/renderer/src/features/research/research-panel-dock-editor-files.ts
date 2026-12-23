import { useAppStore } from '@/store'
import {
  researchPanelIsOpenInLayout,
  type ResearchPanel,
  type ResearchPanelDockLayout
} from './research-panel-dock-layout'
import {
  editorFileSnapshot,
  type ClosedResearchEditorFile,
  type ClosedResearchPanel
} from './research-panel-closed-stack'

// The files behind the dock's Editor panels, as the dock's closed stack remembers them: a closed
// Editor panel comes back by reopening its file, which has closed with it.

/** Editor panels waiting on their file's save prompt: the file is gone by the time they close. */
const filesAwaitingClose = new Map<string, ClosedResearchEditorFile>()

/** The file a closing Editor panel showed, for its place in the closed stack. */
export function closingResearchEditorFile(
  panel: ResearchPanel
): ClosedResearchEditorFile | undefined {
  const waiting = filesAwaitingClose.get(panel.id)
  if (waiting) {
    filesAwaitingClose.delete(panel.id)
    return waiting
  }
  const file = useAppStore.getState().openFiles.find((entry) => entry.id === panel.target)
  return file ? editorFileSnapshot(file) : undefined
}

/** Keeps an Editor panel's file in mind while its save prompt is open. */
export function holdResearchEditorFileWhileAsking(panel: ResearchPanel): void {
  const file = useAppStore.getState().openFiles.find((entry) => entry.id === panel.target)
  if (file) {
    filesAwaitingClose.set(panel.id, editorFileSnapshot(file))
  }
}

/** True when a closed panel is open again already (for a file: a panel shows that file). */
export function closedResearchPanelIsOpen(
  layout: ResearchPanelDockLayout,
  entry: ClosedResearchPanel
): boolean {
  if (entry.kind !== 'editor') {
    return researchPanelIsOpenInLayout(layout, entry)
  }
  const file = entry.file
  const open = file
    ? useAppStore
        .getState()
        .openFiles.find(
          (candidate) =>
            candidate.filePath === file.filePath &&
            candidate.worktreeId === file.worktreeId &&
            candidate.mode === file.mode
        )
    : undefined
  return (
    open !== undefined && researchPanelIsOpenInLayout(layout, { kind: 'editor', target: open.id })
  )
}
