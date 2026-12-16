import { useState } from 'react'
import { ChevronDown, Clipboard, Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useFigureEditorHandle } from './research-figure-editor-handle'
import {
  copyFigurePng,
  toastExported,
  writeFigureExport,
  type FigureExportFormat,
  type FigureExportOptions
} from './research-figure-export-formats'
import { translate } from '@/i18n/i18n'

const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform)
// Why getters: the detail follows the language when it is read, not when the module loads.
const FORMATS: readonly { format: FigureExportFormat; label: string; readonly detail: string }[] = [
  {
    format: 'pdf',
    label: 'PDF',
    get detail() {
      return translate('research.figures.export.vector', 'vector')
    }
  },
  {
    format: 'svg',
    label: 'SVG',
    get detail() {
      return translate('research.figures.export.vector', 'vector')
    }
  },
  {
    format: 'png300',
    label: 'PNG · 300 dpi',
    get detail() {
      return translate('research.figures.export.slides', 'slides, posters')
    }
  },
  {
    format: 'png600',
    label: 'PNG · 600 dpi',
    get detail() {
      return translate('research.figures.export.print', 'print')
    }
  }
]

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/** Export ▾ (⌘⇧E): PDF first, then SVG and PNG; transparent and selection-only apply to all. */
export function ResearchFigureExportMenu({
  open,
  onOpenChange,
  selectionCount,
  disabled
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectionCount: number
  disabled: boolean
}): React.JSX.Element {
  const [options, setOptions] = useState<FigureExportOptions>({
    transparent: false,
    selectionOnly: false
  })
  const [busy, setBusy] = useState(false)
  const effective = { ...options, selectionOnly: options.selectionOnly && selectionCount > 0 }

  async function run(format: FigureExportFormat): Promise<void> {
    const handle = useFigureEditorHandle.getState().handle
    if (!handle) {
      return
    }
    setBusy(true)
    try {
      const path = await writeFigureExport({ ...handle, format, options: effective })
      toastExported(handle.target.owner, path)
    } catch (cause) {
      toast.error(
        translate('research.figures.ui.FigureExportMenu.1e94a8af', 'Export failed. {{value0}}', {
          value0: errorText(cause)
        })
      )
    } finally {
      setBusy(false)
    }
  }

  async function copy(): Promise<void> {
    const handle = useFigureEditorHandle.getState().handle
    if (!handle) {
      return
    }
    try {
      await copyFigurePng(handle.api, effective)
      toast.success(
        translate('research.figures.ui.FigureExportMenu.cca9e84c', 'PNG copied to the clipboard')
      )
    } catch (cause) {
      toast.error(
        translate('research.figures.ui.FigureExportMenu.7e58e98f', 'Copy failed. {{value0}}', {
          value0: errorText(cause)
        })
      )
    }
  }

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          size="xs"
          variant="ghost"
          className="h-7"
          aria-label={translate('research.figures.ui.FigureExportMenu.60339a97', 'Export')}
          title={translate('research.figures.ui.FigureExportMenu.c40bd923', 'Export ({{value0}})', {
            value0: isMac ? '⌘⇧E' : 'Ctrl+Shift+E'
          })}
          disabled={disabled || busy}
        >
          <Download aria-hidden className={busy ? 'animate-pulse' : undefined} />{' '}
          {translate('research.figures.ui.FigureExportMenu.60339a97', 'Export')}
          <ChevronDown aria-hidden className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60">
        <DropdownMenuLabel>
          {effective.selectionOnly
            ? translate(
                'research.figures.ui.FigureExportMenu.b638b9e8',
                'Export {{value0}} selected',
                { value0: selectionCount }
              )
            : translate('research.figures.ui.FigureExportMenu.508a9c89', 'Export the page')}
        </DropdownMenuLabel>
        {FORMATS.map((entry) => (
          <DropdownMenuItem key={entry.format} onSelect={() => void run(entry.format)}>
            <span className="flex-1">{entry.label}</span>
            <DropdownMenuShortcut>{entry.detail}</DropdownMenuShortcut>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={options.transparent}
          onSelect={(event) => event.preventDefault()}
          onCheckedChange={(checked) => setOptions({ ...options, transparent: checked === true })}
        >
          {translate('research.figures.ui.FigureExportMenu.2298a6bd', 'Transparent background')}
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={effective.selectionOnly}
          disabled={selectionCount === 0}
          onSelect={(event) => event.preventDefault()}
          onCheckedChange={(checked) => setOptions({ ...options, selectionOnly: checked === true })}
        >
          {translate('research.figures.ui.FigureExportMenu.2fe562bf', 'Selection only')}
          {selectionCount === 0
            ? translate('research.figures.ui.FigureExportMenu.4ce81c1a', '(select something first)')
            : ''}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void copy()}>
          <Clipboard aria-hidden />{' '}
          {translate('research.figures.ui.FigureExportMenu.4ae59825', 'Copy PNG to clipboard')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
