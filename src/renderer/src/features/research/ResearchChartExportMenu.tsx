import { Copy, Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { copyImageToClipboard } from '@/lib/clipboard-image-copy'
import { isWebClientLocation } from '@/lib/web-client-location'
import { runDownloadWithToast } from './research-figure-download'
import { saveBlobToComputer } from '@/lib/image-save-copy'

export type ChartImageSource = {
  /** Draws the chart as a PNG when asked; the chart may have changed since it was rendered. */
  png: () => Promise<Blob>
  fileName: string
}

function saveChart(source: ChartImageSource): void {
  void runDownloadWithToast(async () => saveBlobToComputer(await source.png(), source.fileName))
}

async function copyChart(source: ChartImageSource): Promise<void> {
  try {
    await copyImageToClipboard(await source.png())
    toast.success(translate('lib.imageSaveCopy.copied', 'Image copied'))
  } catch (cause) {
    toast.error(translate('lib.imageSaveCopy.copyFailed', "Couldn't copy image"), {
      description: cause instanceof Error ? cause.message : undefined
    })
  }
}

/** Save as PNG and Copy image for a chart, in the chart's own small header and its right-click. */
export function ChartExportButton({ source }: { source: ChartImageSource }): React.JSX.Element {
  const label = translate('research.chart.export', 'Chart image')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={label}
          title={translate('research.chart.exportTooltip', 'Save or copy this chart as an image')}
        >
          <Download aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {isWebClientLocation() ? null : (
          <DropdownMenuItem onSelect={() => saveChart(source)}>
            <Download aria-hidden />
            {translate('research.chart.savePng', 'Save as PNG…')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => void copyChart(source)}>
          <Copy aria-hidden />
          {translate('research.chart.copyImage', 'Copy image')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The chart's right-click menu: the same two actions, where the pointer already is. */
export function ChartExportContextMenu({
  source,
  children
}: {
  source: ChartImageSource
  children: React.ReactElement
}): React.JSX.Element {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        {isWebClientLocation() ? null : (
          <ContextMenuItem onSelect={() => saveChart(source)}>
            <Download aria-hidden />
            {translate('research.chart.savePng', 'Save as PNG…')}
          </ContextMenuItem>
        )}
        <ContextMenuItem onSelect={() => void copyChart(source)}>
          <Copy aria-hidden />
          {translate('research.chart.copyImage', 'Copy image')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
