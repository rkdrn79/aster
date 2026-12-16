import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { undoFileExplorer } from './fileExplorerUndoRedo'
import type { DeleteDestination } from './file-explorer-delete-undo'

/**
 * What the Files panel says after a delete. Why a toast: a delete used to leave only an empty row,
 * and ⌘Z was the one way back. One id, so a batch leaves the toast of the last delete, which is
 * the one Undo reverses.
 */
export function showFileDeletedToast(
  name: string,
  destination: DeleteDestination,
  isWindows: boolean,
  /** The explorer can put it back: its text or a copy was kept, or a server holds it in the project trash. */
  canUndo: boolean
): void {
  const message =
    destination === 'permanent'
      ? translate('research.panels.files.deleted', "Deleted '{{name}}'", { name })
      : destination === 'project-trash'
        ? translate(
            'research.panels.files.projectTrashed',
            "Moved '{{name}}' to the project trash",
            { name }
          )
        : isWindows
          ? translate('research.panels.files.recycled', "Moved '{{name}}' to the Recycle Bin", {
              name
            })
          : translate('research.panels.files.trashed', "Moved '{{name}}' to the Trash", { name })
  const description =
    destination === 'project-trash'
      ? translate(
          'research.panels.files.projectTrashKept',
          'Kept for 7 days in .aster/local/trash.'
        )
      : destination === 'trash' && !canUndo
        ? isWindows
          ? translate(
              'research.panels.files.tooBigToUndoRecycle',
              'Too big to undo here. Restore it from the Recycle Bin.'
            )
          : translate(
              'research.panels.files.tooBigToUndo',
              'Too big to undo here. Restore it from the Trash.'
            )
        : undefined
  toast(message, {
    id: 'file-explorer-delete',
    ...(description ? { description } : {}),
    ...(canUndo
      ? {
          action: {
            label: translate('research.panels.files.undo', 'Undo'),
            onClick: () => {
              void undoFileExplorer().catch((error: unknown) =>
                toast.error(
                  error instanceof Error
                    ? error.message
                    : translate('research.panels.files.undoFailed', "Couldn't undo the delete")
                )
              )
            }
          }
        }
      : {})
  })
}
