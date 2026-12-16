import { useAppStore } from '@/store'
import { requestEditorFileClose } from '@/components/editor/editor-autosave'
import { needsSavePromptOnClose } from '@/store/slices/editor/buffers/editor-buffer-close-rule'
import type { ResearchPanel, ResearchPanelDockLayout } from './research-panel-dock-layout'

/** True when any project's dock still has an Editor panel on this open file. */
function researchEditorFileIsShown(
  layouts: Readonly<Record<string, ResearchPanelDockLayout>>,
  fileId: string
): boolean {
  return Object.values(layouts).some((layout) =>
    Object.values(layout.panels).some((panel) => panel.kind === 'editor' && panel.target === fileId)
  )
}

/**
 * Closes the file behind an Editor panel the person just closed. The hub opens a file as a tab
 * of the hidden Code layout too (the panel shares its buffer), and with no panel left to show it
 * that tab would stay open where nobody sees it. A file with unsaved edits asks to save first,
 * the way closing its Code-layout tab does.
 */
function releaseResearchEditorFile(fileId: string): void {
  const state = useAppStore.getState()
  if (!state.openFiles.some((file) => file.id === fileId)) {
    return
  }
  if (needsSavePromptOnClose(state, fileId)) {
    // Why: the Code layout's close queue owns the save-or-discard dialog and closes the file after.
    requestEditorFileClose(fileId)
    return
  }
  state.closeFile(fileId)
}

/**
 * After a project's dock changed: the files of Editor panels it lost (closed, or the oldest hidden
 * tab making room) close unless another panel still shows them.
 */
export function releaseResearchEditorFilesOfClosedPanels(
  before: ResearchPanelDockLayout,
  after: ResearchPanelDockLayout,
  layouts: Readonly<Record<string, ResearchPanelDockLayout>>
): void {
  for (const panel of Object.values(before.panels)) {
    if (
      panel.kind === 'editor' &&
      panel.target &&
      !(panel.id in after.panels) &&
      !researchEditorFileIsShown(layouts, panel.target)
    ) {
      releaseResearchEditorFile(panel.target)
    }
  }
}

/**
 * Closing an Editor panel whose file has unsaved edits asks first, and the panel stays until the
 * file is saved or discarded. Why: the file lives on in the hidden Code layout, so a panel that
 * closed before the answer would leave the edits where nobody sees them after "Cancel". True when
 * the prompt took over; `closePanel` then runs once the file has closed.
 */
export function askBeforeClosingResearchEditorPanel(
  panel: ResearchPanel,
  layouts: Readonly<Record<string, ResearchPanelDockLayout>>,
  closePanel: () => void
): boolean {
  if (!researchEditorPanelHoldsUnsavedFile(panel, layouts) || !panel.target) {
    return false
  }
  requestEditorFileClose(panel.target, { onClosed: closePanel })
  return true
}

/**
 * True when closing this Editor panel would close a file with unsaved edits: no other panel shows
 * the file, so it would leave with the panel. A full dock never lets such a tab go silently.
 */
export function researchEditorPanelHoldsUnsavedFile(
  panel: ResearchPanel,
  layouts: Readonly<Record<string, ResearchPanelDockLayout>>
): boolean {
  if (panel.kind !== 'editor' || !panel.target) {
    return false
  }
  const fileId = panel.target
  const shownElsewhere = Object.values(layouts).some((layout) =>
    Object.values(layout.panels).some(
      (other) => other.id !== panel.id && other.kind === 'editor' && other.target === fileId
    )
  )
  const state = useAppStore.getState()
  return (
    !shownElsewhere &&
    state.openFiles.some((file) => file.id === fileId) &&
    needsSavePromptOnClose(state, fileId)
  )
}
