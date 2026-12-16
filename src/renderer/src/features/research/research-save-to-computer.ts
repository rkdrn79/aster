// One way to get text out of a research panel: copy it with a toast, or save it to this Mac in a
// file the person names. The save dialog opens in the last folder used (first ~/Downloads), and
// the toast offers Reveal in Finder, like every figure download.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { describeClipboardWriteFailure } from '@/lib/clipboard-write-failure'
import { saveBlobToComputer } from '@/lib/image-save-copy'
import { runDownloadWithToast } from './research-figure-download'

type SaveResult = { canceled: true } | { canceled: false; destinationPath: string }

/** Copies text, then says so; `what` ("Run id", "BibTeX") names it in the toast. */
export async function copyTextWithToast(text: string, what?: string): Promise<boolean> {
  try {
    await window.api.ui.writeClipboardText(text)
    toast.success(
      what
        ? translate('research.copy.copiedWhat', 'Copied {{what}}', { what })
        : translate('research.copy.copied', 'Copied')
    )
    return true
  } catch (cause) {
    toast.error(translate('research.copy.failed', "Couldn't copy"), {
      description: describeClipboardWriteFailure(cause)
    })
    return false
  }
}

/** Saves text this page holds as a file on this Mac (the person picks where). */
export function saveTextToComputer(
  text: string,
  suggestedName: string,
  mimeType = 'text/plain;charset=utf-8'
): Promise<SaveResult> {
  return saveBlobToComputer(new Blob([text], { type: mimeType }), suggestedName)
}

/** Saves text with the same toasts as a figure download: where it went, or why it did not. */
export function saveTextWithToast(
  text: string,
  suggestedName: string,
  mimeType?: string
): Promise<void> {
  return runDownloadWithToast(() => saveTextToComputer(text, suggestedName, mimeType))
}

/** A file name safe on every platform, from a title: letters, digits, dots, dashes, underscores. */
export function safeDownloadName(title: string, fallback: string): string {
  const cleaned = title
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80)
  return cleaned || fallback
}
