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
import type { TerminalController } from './use-terminal-controller'
import { EditorUnsavedCloseDialog } from './editor/EditorUnsavedCloseDialog'

export function TerminalWorkspaceDialogs({
  controller
}: {
  controller: TerminalController
}): React.JSX.Element {
  const {
    confirmNativeWindowClose,
    handleSaveDialogCancel,
    handleSaveDialogDiscard,
    handleSaveDialogSave,
    saveDialogFile,
    saveDialogFileId,
    setWindowCloseDialogOpen,
    windowCloseDialogKind,
    windowCloseDialogOpen
  } = controller
  return (
    <>
      <EditorUnsavedCloseDialog
        open={saveDialogFileId !== null}
        file={saveDialogFile ?? null}
        onSave={handleSaveDialogSave}
        onDiscard={handleSaveDialogDiscard}
        onCancel={handleSaveDialogCancel}
      />

      <Dialog
        open={windowCloseDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            setWindowCloseDialogOpen(false)
          }
        }}
      >
        <DialogContent className="max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="text-sm">
              {translate('auto.components.Terminal.2fa9c69ff3', 'Close window?')}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {windowCloseDialogKind === 'unverifiable'
                ? translate(
                    'auto.components.Terminal.b7c1f0a934',
                    'A remote host could not be reached, so Aster cannot tell whether work is still running there. Close the window anyway?'
                  )
                : translate(
                    'auto.components.Terminal.7958465754',
                    'There are terminals with running processes. Close the window anyway?'
                  )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setWindowCloseDialogOpen(false)}
            >
              {translate('auto.components.Terminal.f82e9f02df', 'Cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              autoFocus
              onClick={() => {
                setWindowCloseDialogOpen(false)
                confirmNativeWindowClose()
              }}
            >
              {translate('auto.components.Terminal.73768427cf', 'Close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
