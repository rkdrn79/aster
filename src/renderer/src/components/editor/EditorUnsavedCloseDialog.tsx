import { basename } from '@/lib/path'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'

/**
 * "Save before closing?" for a file with unsaved edits: the Workbench's prompt, and a project
 * window's for the files its Editor panels show.
 */
export function EditorUnsavedCloseDialog({
  open,
  file,
  onSave,
  onDiscard,
  onCancel
}: {
  open: boolean
  file: { relativePath: string } | null
  onSave: () => void
  onDiscard: () => void
  onCancel: () => void
}): React.JSX.Element {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onCancel()
        }
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-sm">
            {translate('auto.components.Terminal.21295c6b8c', 'Unsaved changes')}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {file
              ? translate(
                  'auto.components.Terminal.61ed600d29',
                  '"{{value0}}" has unsaved changes. Do you want to save before closing?',
                  { value0: basename(file.relativePath) }
                )
              : translate('auto.components.Terminal.46e08bc5c8', 'This file has unsaved changes.')}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>
            {translate('auto.components.Terminal.f82e9f02df', 'Cancel')}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onDiscard}>
            {translate('auto.components.Terminal.0037b21794', "Don't save")}
          </Button>
          <Button type="button" size="sm" onClick={onSave}>
            {translate('auto.components.Terminal.cd51e28d8b', 'Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
