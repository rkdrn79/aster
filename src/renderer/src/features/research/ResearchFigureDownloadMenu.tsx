import { useState, type ComponentType, type ReactNode } from 'react'
import { Archive, Copy, Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { translate } from '@/i18n/i18n'
import { copyImageFromSrcWithToast } from '@/lib/image-save-copy'
import { isWebClientLocation } from '@/lib/web-client-location'
import { useFigureEditorHandle } from './research-figure-editor-handle'
import { listedFigure, listedPlot } from './research-figure-selection'
import { useResearchFigures } from './research-figures-store'
import { exportAllFigures } from './research-figures-zip'
import {
  downloadProjectFile,
  figureDownloadItems,
  plotDownloadItems,
  runDownloadWithToast,
  type FigureDownloadFormat,
  type FigureDownloadItem
} from './research-figure-download'
import type { ProjectFileOwner } from './research-project-files'
import { projectImageSrc } from './research-project-images'

/** A figure or plot the Download menu offers, by where its files live. */
export type FigureDownloadSubject = { kind: 'figure' | 'plot'; folder: string; slug: string }

const t = translate

function formatLabel(format: FigureDownloadFormat): string {
  switch (format) {
    case 'png':
      return t('research.figures.download.png', 'PNG')
    case 'print':
      return t('research.figures.download.print', 'PNG for print')
    case 'pdf':
      return 'PDF'
    case 'svg':
      return 'SVG'
    case 'source':
      return t('research.figures.download.source', 'Excalidraw source')
  }
}

function formatDetail(item: FigureDownloadItem, subject: FigureDownloadSubject): string {
  if (!item.available) {
    return t('research.figures.download.notRendered', 'not rendered yet')
  }
  switch (item.format) {
    case 'png':
      return '216 dpi'
    case 'print':
      return '150 dpi'
    case 'pdf':
      return item.rasterDraft
        ? t('research.figures.download.serverDraft', 'server draft')
        : subject.kind === 'plot'
          ? ''
          : t('research.figures.download.vector', 'vector')
    case 'svg':
      return t('research.figures.download.vector', 'vector')
    case 'source':
      return '.excalidraw'
  }
}

type MenuItemProps = {
  onSelect?: (event: Event) => void
  disabled?: boolean
  className?: string
  children: ReactNode
}

/**
 * Download's rows for one figure or plot: each format with its resolution or kind, a PDF that is
 * only the server's picture draft said so (with the vector render offered while the figure is
 * open), and Copy image. Shared by the header menu and the list's context menu.
 */
export function FigureDownloadItems({
  owner,
  subject,
  items,
  Item,
  Separator,
  Shortcut
}: {
  owner: ProjectFileOwner
  subject: FigureDownloadSubject
  items: FigureDownloadItem[] | null
  Item: ComponentType<MenuItemProps>
  Separator: ComponentType
  Shortcut: ComponentType<{ children: ReactNode }>
}): React.JSX.Element {
  const handle = useFigureEditorHandle((state) => state.handle)
  const editing =
    subject.kind === 'figure' &&
    handle?.target.slug === subject.slug &&
    handle.target.folder === subject.folder
  if (!items) {
    return <Item disabled>{t('research.figures.download.checking', 'Checking files…')}</Item>
  }
  const download = (item: FigureDownloadItem): void => {
    void runDownloadWithToast(() => downloadProjectFile(owner, item.path, item.fileName))
  }
  const renderThenDownload = (item: FigureDownloadItem): void => {
    void runDownloadWithToast(async () => {
      // Why exportNow: Aster here writes the PDF and SVG again as vector from the saved scene.
      await useFigureEditorHandle.getState().handle?.exportNow()
      return downloadProjectFile(owner, item.path, item.fileName)
    })
  }
  const png = items.find((item) => item.format === 'png' && item.available)
  const copy = async (): Promise<void> => {
    const current = useFigureEditorHandle.getState().handle
    if (editing && current) {
      const { copyFigurePng } = await import('./research-figure-export-formats')
      await copyFigurePng(current.api, { transparent: false, selectionOnly: false })
        .then(() => copyImageToast(true))
        .catch(() => copyImageToast(false))
      return
    }
    const src = png ? await projectImageSrc(owner, png.path).catch(() => null) : null
    if (src) {
      await copyImageFromSrcWithToast(src)
    }
  }
  return (
    <>
      {items.map((item) => (
        <Item key={item.format} disabled={!item.available} onSelect={() => download(item)}>
          <span className="flex-1">{formatLabel(item.format)}</span>
          <Shortcut>{formatDetail(item, subject)}</Shortcut>
        </Item>
      ))}
      {items.some((item) => item.rasterDraft) ? (
        <Item
          disabled={!editing}
          onSelect={() => {
            const pdf = items.find((item) => item.format === 'pdf')
            if (pdf) {
              renderThenDownload(pdf)
            }
          }}
        >
          {editing
            ? t('research.figures.download.renderPdf', 'Render vector PDF, then download')
            : t('research.figures.download.openToRender', 'Open the figure to render a vector PDF')}
        </Item>
      ) : null}
      <Separator />
      <Item disabled={!png && !editing} onSelect={() => void copy()}>
        <Copy aria-hidden /> {t('research.figures.download.copyImage', 'Copy image')}
      </Item>
    </>
  )
}

function copyImageToast(ok: boolean): void {
  if (ok) {
    toast.success(t('lib.imageSaveCopy.copied', 'Image copied'))
  } else {
    toast.error(t('lib.imageSaveCopy.copyFailed', "Couldn't copy image"))
  }
}

/** Loads the download rows when the menu opens, so the files' state is current. */
export function useFigureDownloadItems(
  owner: ProjectFileOwner,
  subject: FigureDownloadSubject
): { items: FigureDownloadItem[] | null; load: (open: boolean) => void } {
  const [items, setItems] = useState<FigureDownloadItem[] | null>(null)
  const load = (open: boolean): void => {
    if (!open) {
      return
    }
    setItems(null)
    const read = subject.kind === 'figure' ? figureDownloadItems : plotDownloadItems
    void read(owner, subject).then(setItems, () => setItems([]))
  }
  return { items, load }
}

/**
 * Download for the open figure or plot, in the Figures header: an icon in a hub panel's tab bar,
 * a quiet button beside Focus on the page. With nothing open it offers only the whole project's
 * archive. Hidden in the web client, which has no save dialog.
 */
export function ResearchFigureDownloadMenu({
  owner,
  subject,
  inPanel
}: {
  owner: ProjectFileOwner
  /** The open figure or plot; null offers the archive of every figure alone. */
  subject: FigureDownloadSubject | null
  inPanel: boolean
}): React.JSX.Element | null {
  const { items, load } = useFigureDownloadItems(
    owner,
    subject ?? { kind: 'figure', folder: '', slug: '' }
  )
  if (isWebClientLocation()) {
    return null
  }
  const label = t('research.figures.download.label', 'Download')
  const trigger = inPanel ? (
    <Button size="icon-bar" variant="quiet" aria-label={label}>
      <Download aria-hidden />
    </Button>
  ) : (
    <Button size="xs" variant="ghost" aria-label={label}>
      <Download aria-hidden /> {label}
    </Button>
  )
  return (
    <DropdownMenu onOpenChange={subject ? load : undefined}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {t('research.figures.download.tooltip', 'Download to this computer')}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="min-w-60">
        {subject ? (
          <>
            <DropdownMenuLabel>
              <span className="block truncate" title={subject.slug}>
                {subject.slug}
              </span>
            </DropdownMenuLabel>
            <FigureDownloadItems
              owner={owner}
              subject={subject}
              items={items}
              Item={DropdownMenuItem}
              Separator={DropdownMenuSeparator}
              Shortcut={DropdownMenuShortcut}
            />
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem
          onSelect={() => void exportAllFigures(owner, useResearchFigures.getState().listing)}
        >
          <Archive aria-hidden />
          <span className="flex-1">{t('research.figures.zip.menu', 'All figures (.zip)')}</span>
          <DropdownMenuShortcut>
            {t('research.figures.zip.hint', 'pictures, PDF, SVG, sources')}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Download in the Figures header for whichever figure or plot is open; the archive alone otherwise. */
export function ResearchFiguresHeaderDownload({
  owner,
  inPanel,
  browsing
}: {
  owner: ProjectFileOwner
  inPanel: boolean
  /** The panel shows the list alone: no figure is open yet. */
  browsing: boolean
}): React.JSX.Element | null {
  const selected = useResearchFigures((state) => state.selected)
  const listing = useResearchFigures((state) => state.listing)
  const open =
    selected?.kind === 'figure'
      ? listedFigure(listing, selected.slug)
      : selected?.kind === 'plot'
        ? listedPlot(listing, selected.slug)
        : null
  const anything = listing.figures.length + listing.plots.length + listing.others.length > 0
  if (!anything) {
    return null
  }
  const subject: FigureDownloadSubject | null =
    !browsing && open && selected && selected.kind !== 'file'
      ? { kind: selected.kind, folder: open.folder, slug: open.slug }
      : null
  return <ResearchFigureDownloadMenu owner={owner} inPanel={inPanel} subject={subject} />
}

/** Download (and Copy image, for a picture) beside a read-only figure file's other actions. */
export function ResearchFigureFileDownload({
  owner,
  path,
  name,
  imageSrc,
  className
}: {
  owner: ProjectFileOwner
  path: string
  name: string
  imageSrc: string | null
  className?: string
}): React.JSX.Element | null {
  if (isWebClientLocation()) {
    return null
  }
  return (
    <>
      {imageSrc ? (
        <Button
          size="xs"
          variant="outline"
          className={className}
          onClick={() => void copyImageFromSrcWithToast(imageSrc)}
        >
          <Copy aria-hidden /> {t('research.figures.download.copyImage', 'Copy image')}
        </Button>
      ) : null}
      <Button
        size="xs"
        variant="outline"
        className={imageSrc ? undefined : className}
        onClick={() => void runDownloadWithToast(() => downloadProjectFile(owner, path, name))}
      >
        <Download aria-hidden /> {t('research.figures.download.label', 'Download')}
      </Button>
    </>
  )
}

/**
 * A row's right-click menu with Download, for rows that have no menu of their own. `before` adds
 * the row's own actions above it (a plot's LaTeX line, its path).
 */
export function FigureDownloadContextMenu({
  owner,
  subject,
  before,
  children
}: {
  owner: ProjectFileOwner
  subject: FigureDownloadSubject
  before?: ReactNode
  children: React.ReactElement
}): React.JSX.Element {
  const { items, load } = useFigureDownloadItems(owner, subject)
  if (isWebClientLocation()) {
    return children
  }
  return (
    <ContextMenu onOpenChange={load}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-56">
        {before ? (
          <>
            {before}
            <ContextMenuSeparator />
          </>
        ) : null}
        <ContextMenuLabel>{t('research.figures.download.label', 'Download')}</ContextMenuLabel>
        <FigureDownloadItems
          owner={owner}
          subject={subject}
          items={items}
          Item={ContextMenuItem}
          Separator={ContextMenuSeparator}
          Shortcut={ContextMenuShortcut}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** A read-only figure file's right-click menu: Download, and Copy image for a picture. */
export function FileDownloadContextMenu({
  owner,
  path,
  name,
  signature,
  children
}: {
  owner: ProjectFileOwner
  path: string
  name: string
  signature?: string
  children: React.ReactElement
}): React.JSX.Element {
  if (isWebClientLocation()) {
    return children
  }
  const picture = /\.(png|jpe?g|gif|webp|svg)$/i.test(name)
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        <ContextMenuItem
          onSelect={() => void runDownloadWithToast(() => downloadProjectFile(owner, path, name))}
        >
          <Download aria-hidden /> {t('research.figures.download.label', 'Download')}
        </ContextMenuItem>
        {picture ? (
          <ContextMenuItem
            onSelect={() =>
              void projectImageSrc(owner, path, signature).then((src) =>
                src ? copyImageFromSrcWithToast(src) : undefined
              )
            }
          >
            <Copy aria-hidden /> {t('research.figures.download.copyImage', 'Copy image')}
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  )
}
