import { Copy, Download } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { isWebClientLocation } from '@/lib/web-client-location'
import { copyImageFromSrcWithToast, saveImageFromSrcWithToast } from '@/lib/image-save-copy'

/** Copy image and Save image as… at the end of the image viewer's status bar. */
export function ImageViewerFileActions({
  src,
  filename
}: {
  src: string
  filename: string
}): React.JSX.Element | null {
  // Why: the web client has neither the image clipboard nor a save dialog.
  if (isWebClientLocation()) {
    return null
  }
  const copyLabel = translate('components.editor.imageViewer.copyImage', 'Copy image')
  const saveLabel = translate('components.editor.imageViewer.saveImageAs', 'Save image as…')
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1">
      <button
        type="button"
        className="rounded p-1 hover:bg-accent hover:text-foreground"
        aria-label={copyLabel}
        title={copyLabel}
        onClick={() => void copyImageFromSrcWithToast(src)}
      >
        <Copy size={14} />
      </button>
      <button
        type="button"
        className="rounded p-1 hover:bg-accent hover:text-foreground"
        aria-label={saveLabel}
        title={saveLabel}
        onClick={() => void saveImageFromSrcWithToast(src, filename)}
      >
        <Download size={14} />
      </button>
    </div>
  )
}
