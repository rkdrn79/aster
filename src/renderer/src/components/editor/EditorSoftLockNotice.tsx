import { Lock } from 'lucide-react'
import type { OpenFile } from '@/store/slices/editor'
import { translate } from '@/i18n/i18n'
import { formatBytes } from '../status-bar/workspace-space-format'
import { unlockEditorFile, type SoftLockReason } from './editor-soft-lock'

export function softLockExplanation(reason: SoftLockReason): string {
  if (reason.kind === 'large') {
    return translate('editor.softLock.large', 'Large file ({{size}}); editing it can be slow.', {
      size: formatBytes(reason.size)
    })
  }
  switch (reason.generated) {
    case 'paper-build':
      return translate(
        'editor.softLock.paperBuild',
        'Built from your LaTeX source, so a rebuild overwrites edits.'
      )
    case 'figure-export':
      return translate(
        'editor.softLock.figureExport',
        'Exported from a figure; edit the figure and export again.'
      )
    case 'cache':
      return translate('editor.softLock.cache', "Aster's cache; it is rewritten when needed.")
    case 'local-state':
      return translate(
        'editor.softLock.localState',
        "Aster's notes for this computer; Aster rewrites them."
      )
    case 'synctex':
      return translate(
        'editor.softLock.synctex',
        'Written by the LaTeX build to link the PDF and the source.'
      )
  }
}

/** The "Read only" lock for a file that is locked softly, with why and a way to edit it anyway. */
export function EditorSoftLockNotice({
  file,
  reason,
  compact = false
}: {
  file: Pick<OpenFile, 'id'>
  reason: SoftLockReason
  /** In a panel's tab bar there is no room for the sentence: it is the tooltip and Monaco's own message. */
  compact?: boolean
}): React.JSX.Element {
  const explanation = softLockExplanation(reason)
  const readOnly = translate('components.editor.readOnly', 'Read only')
  const editAnywayLabel = translate('editor.softLock.editAnyway', 'Edit anyway')
  const editAnyway = (
    <button
      type="button"
      title={`${readOnly}: ${explanation}`}
      className="min-w-0 shrink truncate rounded-md px-1.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
      onClick={() => unlockEditorFile(file.id)}
    >
      {editAnywayLabel}
    </button>
  )
  if (compact) {
    // Why an icon: the panel's tab bar leaves room for about 24 px here, and text was clipped by the tab.
    return (
      <span data-testid="editor-soft-lock" className="flex shrink-0 items-center">
        <button
          type="button"
          aria-label={editAnywayLabel}
          title={`${readOnly}: ${explanation}\n${editAnywayLabel}`}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          onClick={() => unlockEditorFile(file.id)}
        >
          <Lock size={14} aria-hidden />
        </button>
      </span>
    )
  }
  return (
    <span
      data-testid="editor-soft-lock"
      title={`${readOnly}: ${explanation}`}
      className="flex min-w-0 shrink items-center gap-1 px-1 text-xs text-muted-foreground"
    >
      <Lock size={12} aria-hidden className="shrink-0" />
      <span className="shrink-0">{readOnly}</span>
      <span className="min-w-0 truncate">· {explanation}</span>
      {editAnyway}
    </span>
  )
}
