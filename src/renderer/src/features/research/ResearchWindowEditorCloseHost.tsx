import { useAppStore } from '@/store'
import { EditorUnsavedCloseDialog } from '@/components/editor/EditorUnsavedCloseDialog'
import { useTerminalEditorCloseFoundation } from '@/components/use-terminal-editor-close-foundation'
import { useTerminalEditorCloseQueue } from '@/components/use-terminal-editor-close-queue'
import { useTerminalEditorCloseDialogActions } from '@/components/use-terminal-editor-close-dialog-actions'

/**
 * A project window's answer to "close this file": the Workbench's own close queue and its "Save
 * before closing?" prompt, for the files its Editor panels show. Without it, closing an Editor
 * panel with unsaved edits would wait for a prompt no one shows.
 */
export function ResearchWindowEditorCloseHost(): React.JSX.Element {
  const openFiles = useAppStore((state) => state.openFiles)
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  const closeFile = useAppStore((state) => state.closeFile)
  const setActiveFile = useAppStore((state) => state.setActiveFile)
  const setActiveTabType = useAppStore((state) => state.setActiveTabType)
  const foundation = useTerminalEditorCloseFoundation({ openFiles })
  const queue = useTerminalEditorCloseQueue({
    ...foundation,
    activeWorktreeId,
    closeFile,
    setActiveFile,
    setActiveTabType
  })
  const actions = useTerminalEditorCloseDialogActions({ ...foundation, ...queue })
  return (
    <EditorUnsavedCloseDialog
      open={foundation.saveDialogFileId !== null}
      file={foundation.saveDialogFile ?? null}
      onSave={actions.handleSaveDialogSave}
      onDiscard={actions.handleSaveDialogDiscard}
      onCancel={actions.handleSaveDialogCancel}
    />
  )
}
