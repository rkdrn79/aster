import { DOC_PREVIEW_LOAD_PROGRESS_CHANNEL } from '../../shared/doc-preview-scheme'
import { DOC_PREVIEW_PROGRESS_MIN_BYTES } from '../../shared/doc-preview-limits'
import { sendToDocPreviewShell } from './doc-preview-failure-notice'

/** Often enough that the count moves; rarely enough that a fast link sends a handful of messages. */
const PROGRESS_INTERVAL_MS = 120

export type DocPreviewProgressListener = (loadedBytes: number, totalBytes: number) => void

/**
 * Progress for one file of one grant. Why only past a size: a small file loads before a count
 * could be read, so its messages would be noise. The last count (all bytes in) always goes out,
 * because the page can take a while longer to paint and the shell keeps showing it meanwhile.
 */
export function docPreviewProgressReporter(
  grantId: string,
  relativePath: string,
  now: () => number = Date.now
): DocPreviewProgressListener {
  let lastSentAt = Number.NEGATIVE_INFINITY
  return (loadedBytes, totalBytes) => {
    if (totalBytes < DOC_PREVIEW_PROGRESS_MIN_BYTES) {
      return
    }
    const done = loadedBytes >= totalBytes
    const at = now()
    if (!done && at - lastSentAt < PROGRESS_INTERVAL_MS) {
      return
    }
    lastSentAt = at
    sendToDocPreviewShell(DOC_PREVIEW_LOAD_PROGRESS_CHANNEL, {
      grantId,
      relativePath,
      loadedBytes,
      totalBytes
    })
  }
}
