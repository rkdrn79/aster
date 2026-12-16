import { Download, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { useShortcutLabel } from '@/hooks/useShortcutLabel'
import { ResearchPanelToolbar, ResearchToolbarIconButton } from './ResearchPanelToolbar'

/**
 * The PDF pane's controls: in the dock tab bar while the pane is a hub panel (its page starts right
 * under the tabs), in a header row of its own on the Writing page.
 */
export function ResearchWritingPdfBar({
  inPanel,
  visible,
  fileName,
  title,
  headingHint,
  downloadLabel,
  downloadDisabled,
  refreshDisabled,
  compiling,
  onDownload,
  onRefresh,
  onCompile
}: {
  inPanel: boolean
  visible: boolean
  fileName: string | null
  /** The full path and build time, as a tooltip. */
  title: string
  headingHint: string
  downloadLabel: string
  downloadDisabled: boolean
  refreshDisabled: boolean
  compiling: boolean
  onDownload: () => void
  onRefresh: () => void
  onCompile: () => void
}): React.JSX.Element | null {
  const refreshLabel = translate('research.writing.pdf.refresh', 'Refresh PDF')
  const compilingLabel = translate('research.writing.pdf.compiling', 'Compiling…')
  const compileKey = useShortcutLabel('research.writing.compile')
  const compileLabel = translate('research.writing.compile', 'Compile')
  const compilePdfLabel = translate('research.writing.pdf.compilePdf', 'Compile PDF')
  if (inPanel) {
    return visible ? (
      <ResearchPanelToolbar order={0}>
        <ResearchToolbarIconButton
          icon={Download}
          label={downloadLabel}
          disabled={downloadDisabled}
          onClick={onDownload}
        />
        <ResearchToolbarIconButton
          icon={RefreshCw}
          label={refreshLabel}
          disabled={refreshDisabled}
          onClick={onRefresh}
        />
        <Button
          size="bar"
          variant="outline"
          disabled={compiling}
          title={`${compileLabel} · ${compileKey}\n${title}`}
          aria-keyshortcuts={compileKey}
          onClick={onCompile}
        >
          {compiling ? compilingLabel : compileLabel}
        </Button>
      </ResearchPanelToolbar>
    ) : null
  }
  return (
    <div className="@container flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 className="shrink-0 text-[13px] font-medium" title={headingHint}>
          PDF
        </h2>
        <span className="truncate font-mono text-2xs text-muted-foreground" title={title}>
          {fileName ?? translate('research.writing.pdf.none', 'No PDF selected')}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          size="xs"
          variant="ghost"
          disabled={downloadDisabled}
          aria-label={downloadLabel}
          title={translate('research.writing.pdf.download', 'Download PDF')}
          onClick={onDownload}
        >
          <Download aria-hidden />
          <span className="hidden @md:inline">{downloadLabel}</span>
        </Button>
        <Button
          size="xs"
          disabled={compiling}
          title={`${compilePdfLabel} · ${compileKey}`}
          onClick={onCompile}
        >
          {compiling ? compilingLabel : compilePdfLabel}
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={refreshLabel}
          title={refreshLabel}
          disabled={refreshDisabled}
          onClick={onRefresh}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>
    </div>
  )
}
