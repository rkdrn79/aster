import { AlertCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import type { DocPreviewFileFailure } from '../../../../../shared/doc-preview-scheme'
import { DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES } from '../../../../../shared/doc-preview-limits'
import { docPreviewFailureDetail } from './doc-preview-failure-messages'

const MB = 1024 * 1024
const GB = 1024 * MB

function unitFor(bytes: number): { divisor: number; symbol: string } {
  return bytes >= GB ? { divisor: GB, symbol: 'GB' } : { divisor: MB, symbol: 'MB' }
}

function amount(bytes: number, divisor: number): string {
  const value = bytes / divisor
  return value >= 10 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, '')
}

/** "48 MB", "3.5 MB", "1.2 GB": how a reader weighs a document at a glance. */
export function formatDocPreviewSize(bytes: number): string {
  const unit = unitFor(bytes)
  return `${amount(bytes, unit.divisor)} ${unit.symbol}`
}

/** "12" and "48 MB": both counts in the total's unit and precision, so the line does not jitter. */
export function formatDocPreviewProgress(
  loadedBytes: number,
  totalBytes: number
): { loaded: string; total: string } {
  const unit = unitFor(totalBytes)
  const total = amount(totalBytes, unit.divisor)
  const decimals = total.includes('.') ? 1 : 0
  const loaded = (Math.min(loadedBytes, totalBytes) / unit.divisor).toFixed(decimals)
  return { loaded, total: `${total} ${unit.symbol}` }
}

export type DocPreviewProgress = { loadedBytes: number; totalBytes: number }

/**
 * The spinner, and under it a quiet count once a large file is on its way. Why the lines are
 * always there, empty or not: the spinner must not hop when the first count arrives.
 */
export function DocPreviewLoadingOverlay({
  progress,
  oversize
}: {
  progress: DocPreviewProgress | null
  oversize: boolean
}): React.JSX.Element {
  const counts = progress
    ? formatDocPreviewProgress(progress.loadedBytes, progress.totalBytes)
    : null
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-editor-surface px-6 text-center">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
      <p className="h-4 text-xs tabular-nums text-muted-foreground">
        {counts
          ? translate(
              'auto.components.editor.HtmlDocPreview.loadingProgress',
              'Loading · {{loaded}} / {{total}}',
              counts
            )
          : null}
      </p>
      <p className="h-4 text-xs text-muted-foreground">
        {oversize
          ? translate(
              'auto.components.editor.HtmlDocPreview.largeDocumentSlowNotice',
              'This is a large document, so it may be slow.'
            )
          : null}
      </p>
    </div>
  )
}

function canOpenAnyway(failure: DocPreviewFileFailure): boolean {
  return (
    failure.sizeBytes !== undefined &&
    failure.limitBytes !== undefined &&
    failure.limitBytes < DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES &&
    failure.sizeBytes <= DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES
  )
}

function oversizeDetail(failure: DocPreviewFileFailure, limitBytes: number): string {
  return canOpenAnyway(failure)
    ? translate(
        'auto.components.editor.HtmlDocPreview.openAnywayDetail',
        'Previews open documents up to {{limit}} right away. A bigger one may be slow to open.',
        { limit: formatDocPreviewSize(limitBytes) }
      )
    : translate(
        'auto.components.editor.HtmlDocPreview.overPreviewCeilingDetail',
        "Documents over {{limit}} can't be previewed. Open it in the editor instead.",
        { limit: formatDocPreviewSize(DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES) }
      )
}

/** What replaces the page when its document did not load, with the way forward when there is one. */
export function DocPreviewUnavailablePanel({
  failure,
  onOpenAnyway,
  onOpenInEditor
}: {
  failure: DocPreviewFileFailure | null
  onOpenAnyway: () => void
  onOpenInEditor: () => void
}): React.JSX.Element {
  const sized =
    failure?.reason === 'too-large' && failure.sizeBytes !== undefined && failure.limitBytes
      ? { sizeBytes: failure.sizeBytes, limitBytes: failure.limitBytes }
      : null
  const title = sized
    ? translate(
        'auto.components.editor.HtmlDocPreview.documentSizeTitle',
        'This document is {{size}}',
        { size: formatDocPreviewSize(sized.sizeBytes) }
      )
    : translate(
        'auto.components.editor.HtmlDocPreview.previewUnavailableTitle',
        'Preview unavailable'
      )
  const detail =
    failure && sized
      ? oversizeDetail(failure, sized.limitBytes)
      : docPreviewFailureDetail(failure?.reason ?? null)
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-editor-surface px-6 text-center">
      <AlertCircle className="size-6 text-muted-foreground" />
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{detail}</p>
      {failure?.reason === 'too-large' ? (
        <div className="mt-1 flex items-center gap-2">
          {canOpenAnyway(failure) ? (
            <Button type="button" size="sm" onClick={onOpenAnyway}>
              {translate('auto.components.editor.HtmlDocPreview.openAnywayAction', 'Open anyway')}
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="ghost" onClick={onOpenInEditor}>
            {translate(
              'auto.components.editor.HtmlDocPreview.openInEditorAction',
              'Open in editor'
            )}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
