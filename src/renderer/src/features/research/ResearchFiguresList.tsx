import { useMemo, useState } from 'react'
import { PanelLeftClose, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import {
  figurePaperState,
  paperCopyPath,
  type FigureListing,
  type FigurePublication,
  type ListedFigure,
  type ListedPlot
} from '../../../../research-harness/research-figures-locations.mjs'
import { figureFilePaths } from '../../../../research-harness/research-figures-model.mjs'
import { plotFilePaths } from '../../../../research-harness/research-figures-plot-files.mjs'
import { ResearchFigureDeleteDialog, ResearchFigureRenameDialog } from './ResearchFigureListDialogs'
import { ResearchFigureListItem } from './ResearchFigureListItem'
import { ResearchPlotListItem } from './ResearchPlotListItem'
import {
  useFigureListMeta,
  useFigureSceneHash,
  useManuscriptText
} from './research-figure-list-meta'
import {
  FIGURE_SEARCH_FROM,
  figureExportState,
  filterFigures,
  type FigureSort
} from './research-figure-list-model'
import { figureUsageLines } from './research-figure-paper-block'
import { largeFileBytes } from './research-figure-thumbnail-reads'
import { setFiguresListMode } from './research-figures-layout-mode'
import type { FigureSelection } from './research-figures-store'
import { plotPaperState, usePlotPublish } from './research-plot-files'
import { usePlotListState } from './research-plot-list-state'
import type { ProjectFileOwner } from './research-project-files'
import { useNearViewport } from './research-media-url'
import { useFigureListActions } from './use-figure-list-actions'
import { ResearchFiguresListBody } from './ResearchFiguresListBody'
import { figureListRows, windowsFigureList, type FigureListRow } from './research-figure-list-rows'
import { FigureDownloadContextMenu } from './ResearchFigureDownloadMenu'
import { PlotMenuItems } from './ResearchPlotMenuItems'
import { OtherFileEntry } from './ResearchFigureOtherFileEntry'

type Props = {
  owner: ProjectFileOwner
  folder: string | null
  manuscript: string | null
  manuscriptSignature: string
  listing: FigureListing
  signatures: Record<string, string>
  publications: Record<string, FigurePublication>
  selected: FigureSelection | null
  onSelect: (selection: FigureSelection) => void
  onNew: () => void
  /** The list has a whole hub panel to itself: figures sit in a grid, with no thumbnail strip to fold to. */
  wide?: boolean
}

function mtime(signature: string | undefined): number {
  return Number(signature?.split(':')[1]) || 0
}

type Actions = ReturnType<typeof useFigureListActions>

/** One figure, filtered by title once its scene is read (the title lives in the scene). */
function FigureEntry({
  props,
  figure,
  manuscriptText,
  query,
  actions
}: {
  props: Props
  figure: ListedFigure
  manuscriptText: string | null
  query: string
  actions: Actions
}): React.JSX.Element | null {
  const { owner, signatures, selected, manuscript, publications } = props
  const { slug } = figure
  const files = figureFilePaths(figure.folder, slug)
  const signature = signatures[files.scene] ?? ''
  const needle = query.trim().toLowerCase()
  const [thumbnailRef, near] = useNearViewport()
  // Why also while searching: a title not read yet may match, and a hidden entry is never near.
  const meta = useFigureListMeta(owner, figure.folder, slug, signature, near || Boolean(needle))
  const usages = manuscriptText ? figureUsageLines(manuscriptText, slug) : []
  const expectedPdf = manuscript ? paperCopyPath(manuscript, slug) : ''
  const record = publications[slug] ?? null
  const paperCopy = Boolean(signatures[expectedPdf])
  // Why only then: telling a current paper copy from an outdated one takes the whole scene.
  const hashWanted = near && figure.location === 'work' && paperCopy && Boolean(record?.sceneSha256)
  const sceneSha256 = useFigureSceneHash(owner, figure.folder, slug, signature, hashWanted)
  const paperState = figurePaperState({
    location: figure.location,
    record,
    paperCopy,
    expectedPdf,
    sceneSha256
  })
  const target = {
    slug,
    title: meta?.title ?? null,
    usages,
    folder: figure.folder,
    paperCopy: figure.location === 'work' && record ? expectedPdf : null
  }
  if (needle && !slug.includes(needle) && !(meta?.title?.toLowerCase().includes(needle) ?? false)) {
    return null
  }
  return (
    <ResearchFigureListItem
      owner={owner}
      folder={figure.folder}
      slug={slug}
      meta={meta}
      thumbnailRef={thumbnailRef}
      active={selected?.kind === 'figure' && selected.slug === slug}
      usages={usages}
      exportState={figureExportState(signature, signatures[files.pdf])}
      paperState={paperState}
      updatingPaper={actions.updating === slug}
      onSelect={() => props.onSelect({ kind: 'figure', slug })}
      onAction={(action) => actions.run(action, target)}
      onUpdatePaper={() => actions.updateInPaper(target)}
    />
  )
}

/** One plot: its preview and run hints, read again whenever its script or run changes. */
function PlotEntry({
  props,
  plot,
  manuscriptText,
  publisher
}: {
  props: Props
  plot: ListedPlot
  manuscriptText: string | null
  publisher: ReturnType<typeof usePlotPublish>
}): React.JSX.Element {
  const { owner, signatures, selected, manuscript, publications } = props
  const { slug } = plot
  const [thumbnailRef, near] = useNearViewport()
  const state = usePlotListState(owner, plot, signatures, near)
  const pngSignature = signatures[plotFilePaths(plot.folder, slug).png]
  return (
    <FigureDownloadContextMenu
      owner={owner}
      subject={{ kind: 'plot', folder: plot.folder, slug }}
      before={<PlotMenuItems owner={owner} folder={plot.folder} slug={slug} />}
    >
      <div>
        <ResearchPlotListItem
          owner={owner}
          slug={slug}
          state={state}
          thumbnailRef={thumbnailRef}
          largePngBytes={plot.png ? largeFileBytes(pngSignature) : null}
          folder={plot.folder}
          active={selected?.kind === 'plot' && selected.slug === slug}
          usages={manuscriptText ? figureUsageLines(manuscriptText, slug) : []}
          paperState={plotPaperState({
            slug,
            manuscript,
            signatures,
            publications,
            scriptSha256: state?.scriptSha256 ?? null
          })}
          updatingPaper={publisher.publishing === slug}
          onSelect={() => props.onSelect({ kind: 'plot', slug })}
          onUpdatePaper={() => void publisher.publish(plot)}
        />
      </div>
    </FigureDownloadContextMenu>
  )
}

/** Every figure of the project, with its menus and badges, and search once there are many. */
export function ResearchFiguresList(props: Props): React.JSX.Element {
  const { owner, folder, manuscript, listing, signatures, selected, onSelect, wide } = props
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<FigureSort>('recent')
  const text = useManuscriptText(owner, manuscript, props.manuscriptSignature)
  // Why plots too: a plot and a diagram never share a name.
  const taken = useMemo(
    () => new Set([...listing.figures, ...listing.plots].map((figure) => figure.slug)),
    [listing]
  )
  const actions = useFigureListActions({ owner, folder, manuscript, taken })
  const publisher = usePlotPublish(owner, manuscript)
  const searchable = listing.figures.length + listing.plots.length >= FIGURE_SEARCH_FROM
  const entries = listing.figures.map((figure) => ({
    figure,
    slug: figure.slug,
    title: null,
    modified: mtime(signatures[figureFilePaths(figure.folder, figure.slug).scene])
  }))
  const shown = searchable ? filterFigures(entries, '', sort) : entries
  const plotEntries = listing.plots.map((plot) => ({
    plot,
    slug: plot.slug,
    title: null,
    modified: mtime(signatures[plotFilePaths(plot.folder, plot.slug).script])
  }))
  const shownPlots = searchable ? filterFigures(plotEntries, query, sort) : plotEntries
  const rows = figureListRows({
    figures: shown.map((entry) => entry.figure),
    plots: shownPlots.map((entry) => entry.plot),
    others: listing.others,
    shadowed: listing.shadowed
  })
  const renderRow = (row: FigureListRow): React.ReactNode => {
    switch (row.kind) {
      case 'figure':
        return (
          <FigureEntry
            key={row.key}
            props={props}
            figure={row.figure}
            query={query}
            manuscriptText={text}
            actions={actions}
          />
        )
      case 'plot':
        return (
          <PlotEntry
            key={row.key}
            props={props}
            plot={row.plot}
            manuscriptText={text}
            publisher={publisher}
          />
        )
      case 'others-heading':
        return (
          <p
            key={row.key}
            className="col-span-full mt-3 px-2 text-2xs font-medium text-muted-foreground"
          >
            {translate('research.figures.list.others', 'Other figures · read-only')}
          </p>
        )
      case 'other':
        return (
          <OtherFileEntry
            key={row.key}
            owner={owner}
            entry={row.entry}
            signature={signatures[`${row.entry.folder}/${row.entry.name}`]}
            active={selected?.kind === 'file' && selected.name === row.entry.name}
            onSelect={() => onSelect({ kind: 'file', name: row.entry.name })}
          />
        )
      case 'shadowed':
        return (
          <p key={row.key} className="col-span-full px-2 py-1 text-2xs text-muted-foreground">
            {translate(
              'research.figures.list.shadowed',
              '{{path}} is left as it is: {{folder}} has a figure with the same name.',
              {
                path: `${row.entry.folder}/${row.entry.slug}.excalidraw`,
                folder:
                  folder ?? translate('research.figures.list.folderFallback', 'the figures folder')
              }
            )}
          </p>
        )
    }
  }
  return (
    <nav
      aria-label={translate('research.navigation.figures', 'Figures')}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex shrink-0 items-center gap-1 px-3 pt-3 pb-2">
        <Button
          size="sm"
          variant="outline"
          className={cn('min-w-0 justify-start', !wide && 'flex-1')}
          aria-label={translate('research.figures.new', 'New figure')}
          onClick={props.onNew}
        >
          <Plus aria-hidden />
          <span className="min-w-0 truncate">
            {translate('research.figures.new', 'New figure')}
          </span>
        </Button>
        {wide ? null : (
          <Button
            size="icon-sm"
            variant="ghost"
            className="shrink-0"
            aria-label={translate('research.figures.list.collapse', 'Collapse figure list')}
            title={translate('research.figures.list.collapseHint', 'Collapse to thumbnails')}
            onClick={() => setFiguresListMode('strip')}
          >
            <PanelLeftClose aria-hidden />
          </Button>
        )}
      </div>
      {searchable ? (
        <div className="flex shrink-0 items-center gap-1 px-3 pb-2">
          <Input
            aria-label={translate('research.figures.list.search', 'Search figures')}
            placeholder={translate('research.figures.list.search', 'Search figures')}
            value={query}
            className="h-7 min-w-0 flex-1"
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label={translate('research.figures.list.sort', 'Sort figures')}
            value={sort}
            className="h-7 rounded-lg border border-border bg-background px-2 text-xs"
            onChange={(event) => setSort(event.target.value === 'name' ? 'name' : 'recent')}
          >
            <option value="recent">
              {translate('research.figures.list.sortRecent', 'Recent')}
            </option>
            <option value="name">{translate('research.figures.list.sortName', 'Name')}</option>
          </select>
        </div>
      ) : null}
      <ResearchFiguresListBody
        rows={rows}
        wide={Boolean(wide)}
        windowed={windowsFigureList(
          listing.figures.length + listing.plots.length + listing.others.length,
          Boolean(query.trim())
        )}
        renderRow={renderRow}
      >
        {!listing.figures.length && !listing.plots.length && !listing.others.length ? (
          <p className="col-span-full px-2 py-2 text-xs text-muted-foreground">
            {translate('research.figures.list.empty', 'No figures in {{folder}} yet.', {
              folder:
                folder ?? translate('research.figures.list.folderFallback', 'the figures folder')
            })}
          </p>
        ) : null}
      </ResearchFiguresListBody>
      {actions.rename ? (
        <ResearchFigureRenameDialog
          request={actions.rename}
          taken={taken}
          onClose={actions.closeRename}
          onRename={actions.submitRename}
        />
      ) : null}
      {actions.confirmDelete ? (
        <ResearchFigureDeleteDialog
          title={actions.confirmDelete.title ?? actions.confirmDelete.slug}
          usages={actions.confirmDelete.usages}
          manuscript={manuscript}
          paperCopy={actions.confirmDelete.paperCopy}
          onClose={actions.closeDelete}
          onDelete={actions.deleteConfirmed}
        />
      ) : null}
    </nav>
  )
}
