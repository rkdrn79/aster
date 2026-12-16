import { ChartLine, FileText, PanelLeftOpen, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type {
  FigureListing,
  ListedPlot
} from '../../../../research-harness/research-figures-locations.mjs'
import { figureFilePaths } from '../../../../research-harness/research-figures-model.mjs'
import { FigureDownloadContextMenu } from './ResearchFigureDownloadMenu'
import { FigureThumbnailImage } from './ResearchFigureListItem'
import { PlotMenuItems } from './ResearchPlotMenuItems'
import { figureDragFile, useDragOut } from './research-drag-out'
import { useFigureListMeta } from './research-figure-list-meta'
import { useNearViewport } from './research-media-url'
import { plotRunHint } from './research-plot-files'
import { usePlotListState } from './research-plot-list-state'
import {
  LIST_FULL_MIN_WIDTH,
  setFiguresListMode,
  useFiguresLayout
} from './research-figures-layout-mode'
import type { FigureSelection } from './research-figures-store'
import type { ProjectFileOwner } from './research-project-files'

const STRIP_TILE =
  'rounded-lg p-1 outline-none transition-colors duration-(--duration-fast) hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40'

function StripFigure({
  owner,
  folder,
  slug,
  signature,
  active,
  onSelect
}: {
  owner: ProjectFileOwner
  folder: string | null
  slug: string
  signature: string
  active: boolean
  onSelect: () => void
}): React.JSX.Element {
  const [thumbnailRef, near] = useNearViewport()
  const meta = useFigureListMeta(owner, folder, slug, signature, near)
  const title = meta?.title ?? slug
  const dragOut = useDragOut(owner, `${folder}/${slug}|${signature}`, () =>
    folder ? figureDragFile(owner, { kind: 'figure', folder, slug }) : Promise.resolve(null)
  )
  return (
    <FigureDownloadContextMenu
      owner={owner}
      subject={{ kind: 'figure', folder: folder ?? '', slug }}
    >
      <button
        type="button"
        aria-label={translate('research.figures.list.openFigure', 'Open figure {{title}}', {
          title
        })}
        aria-current={active ? 'true' : undefined}
        title={title}
        className={cn(STRIP_TILE, active && 'bg-accent')}
        onClick={onSelect}
      >
        <FigureThumbnailImage
          url={meta?.thumbnail}
          thumbnailRef={thumbnailRef}
          dragOut={dragOut}
          className={cn('size-10', active && 'border-foreground/30 shadow-raised')}
        />
      </button>
    </FigureDownloadContextMenu>
  )
}

function StripPlot({
  owner,
  plot,
  signatures,
  active,
  onSelect
}: {
  owner: ProjectFileOwner
  plot: ListedPlot
  signatures: Record<string, string>
  active: boolean
  onSelect: () => void
}): React.JSX.Element {
  const [thumbnailRef, near] = useNearViewport()
  // Why the list's state: a preview over 1 MB is not read for a 40 px thumbnail; the icon stays.
  const state = usePlotListState(owner, plot, signatures, near)
  const hint = state ? plotRunHint(state.run) : null
  const kind = translate('research.figures.plot.tag', 'Plot').toLowerCase()
  const title = hint ? `${plot.slug} · ${kind} · ${hint.toLowerCase()}` : `${plot.slug} · ${kind}`
  const dragOut = useDragOut(owner, `${plot.folder}/${plot.slug}|${state?.run ?? ''}`, () =>
    figureDragFile(owner, { kind: 'plot', folder: plot.folder, slug: plot.slug })
  )
  return (
    <FigureDownloadContextMenu
      owner={owner}
      subject={{ kind: 'plot', folder: plot.folder, slug: plot.slug }}
      before={<PlotMenuItems owner={owner} folder={plot.folder} slug={plot.slug} />}
    >
      <button
        type="button"
        aria-label={translate('research.figures.list.openPlot', 'Open plot {{slug}}', {
          slug: plot.slug
        })}
        aria-current={active ? 'true' : undefined}
        title={title}
        className={cn(STRIP_TILE, active && 'bg-accent')}
        onClick={onSelect}
      >
        <FigureThumbnailImage
          url={state?.png}
          icon={ChartLine}
          thumbnailRef={thumbnailRef}
          dragOut={dragOut}
          className={cn('size-10', active && 'border-foreground/30 shadow-raised')}
        />
      </button>
    </FigureDownloadContextMenu>
  )
}

/** The figure list folded to a 56 px column of thumbnails (narrow windows and focus mode). */
export function ResearchFiguresStrip({
  owner,
  listing,
  signatures,
  selected,
  onSelect,
  onNew
}: {
  owner: ProjectFileOwner
  listing: FigureListing
  signatures: Record<string, string>
  selected: FigureSelection | null
  onSelect: (selection: FigureSelection) => void
  onNew: () => void
}): React.JSX.Element {
  // Why: in a layout too narrow for the full list, expanding it would do nothing.
  const listFits = useFiguresLayout((state) => state.layoutWidth >= LIST_FULL_MIN_WIDTH)
  return (
    <nav
      aria-label={translate('research.navigation.figures', 'Figures')}
      className="flex min-h-0 flex-1 flex-col items-center gap-1 py-2"
    >
      {listFits ? (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={translate('research.figures.list.expand', 'Expand figure list')}
          title={translate('research.figures.list.expandHint', 'Show the figure list')}
          onClick={() => setFiguresListMode('full')}
        >
          <PanelLeftOpen aria-hidden />
        </Button>
      ) : null}
      <Button
        size="icon-sm"
        variant="outline"
        aria-label={translate('research.figures.new', 'New figure')}
        title={translate('research.figures.new', 'New figure')}
        onClick={onNew}
      >
        <Plus aria-hidden />
      </Button>
      <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto pt-1">
        {listing.figures.map((figure) => (
          <StripFigure
            key={figure.slug}
            owner={owner}
            folder={figure.folder}
            slug={figure.slug}
            signature={signatures[figureFilePaths(figure.folder, figure.slug).scene] ?? ''}
            active={selected?.kind === 'figure' && selected.slug === figure.slug}
            onSelect={() => onSelect({ kind: 'figure', slug: figure.slug })}
          />
        ))}
        {listing.plots.map((plot) => (
          <StripPlot
            key={plot.slug}
            owner={owner}
            plot={plot}
            signatures={signatures}
            active={selected?.kind === 'plot' && selected.slug === plot.slug}
            onSelect={() => onSelect({ kind: 'plot', slug: plot.slug })}
          />
        ))}
        {listing.others.map((entry) => (
          <button
            key={entry.name}
            type="button"
            aria-label={translate('research.figures.list.openFile', 'Open {{name}}', {
              name: entry.name
            })}
            title={entry.name}
            aria-current={
              selected?.kind === 'file' && selected.name === entry.name ? 'true' : undefined
            }
            className={cn(
              'flex size-11 items-center justify-center rounded-lg outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40',
              selected?.kind === 'file' && selected.name === entry.name && 'bg-accent'
            )}
            onClick={() => onSelect({ kind: 'file', name: entry.name })}
          >
            <FileText className="size-4 text-muted-foreground" aria-hidden />
          </button>
        ))}
      </div>
    </nav>
  )
}
