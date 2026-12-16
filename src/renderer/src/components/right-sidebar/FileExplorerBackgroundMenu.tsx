import React, { useEffect } from 'react'
import { FilePlus, FolderPlus, Upload } from 'lucide-react'
import { CLOSE_ALL_CONTEXT_MENUS_EVENT } from '@/lib/close-all-context-menus'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'

function stopRightButtonMenuSelection(event: React.PointerEvent): void {
  if (event.button !== 2) {
    return
  }
  // Why: the synthetic trigger sits at the cursor; the right-button release
  // can otherwise land on "New File" and select it immediately.
  event.preventDefault()
  event.stopPropagation()
}

/** Targets creation and paste at the displayed directory while keeping workspace operations rooted at the worktree. */
export function FileExplorerBackgroundMenu({
  open,
  onOpenChange,
  point,
  worktreePath,
  displayDepth = 0,
  onStartNew,
  onUploadFiles
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  point: { x: number; y: number }
  displayDepth?: number
  worktreePath: string
  onStartNew: (type: 'file' | 'folder', dir: string, depth: number) => void
  onUploadFiles?: (dir: string) => void
}): React.JSX.Element {
  useEffect(() => {
    const close = (): void => onOpenChange(false)
    window.addEventListener(CLOSE_ALL_CONTEXT_MENUS_EVENT, close)
    return () => window.removeEventListener(CLOSE_ALL_CONTEXT_MENUS_EVENT, close)
  }, [onOpenChange])

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange} modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          aria-hidden
          tabIndex={-1}
          className="pointer-events-none fixed size-px opacity-0"
          style={{ left: point.x, top: point.y }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-48"
        sideOffset={0}
        align="start"
        onPointerUpCapture={stopRightButtonMenuSelection}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuItem onSelect={() => onStartNew('file', worktreePath, displayDepth)}>
          <FilePlus />
          {translate(
            'auto.components.right.sidebar.FileExplorerBackgroundMenu.21fe46ed36',
            'New file'
          )}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onStartNew('folder', worktreePath, displayDepth)}>
          <FolderPlus />
          {translate(
            'auto.components.right.sidebar.FileExplorerBackgroundMenu.3b5e2dcb8d',
            'New folder'
          )}
        </DropdownMenuItem>
        {onUploadFiles ? (
          <DropdownMenuItem onSelect={() => onUploadFiles(worktreePath)}>
            <Upload />
            {translate('research.panels.files.upload', 'Upload files…')}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
