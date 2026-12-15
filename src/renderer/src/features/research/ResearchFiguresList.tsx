import { useEffect, useMemo, useState } from 'react'
import { FileText, PanelLeftClose, Plus } from 'lucide-react'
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
import { FigureFileSizeTile } from './ResearchFigureFileSizeTile'
import { FigureThumbnailImage, ResearchFigureListItem } from './ResearchFigureListItem'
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
import { largeFileBytes, limitThumbnailRead } from './research-figure-thumbnail-reads'
import { setFiguresListMode } from './research-figures-layout-mode'
import type { FigureSelection } from './research-figures-store'
import { plotPaperState, usePlotPublish } from './research-plot-files'
import { usePlotListState } from './research-plot-list-state'
import { readProjectFile, type ProjectFileOwner } from './research-project-files'
import { useNearViewport } from './research-media-url'
import { useFigureListActions } from './use-figure-list-actions'

const thumbnails = new Map<string, string | null>()

async function fileThumbnailUrl(owner: ProjectFileOwner, path: string): Promise<string | null> {
  const file = await readProjectFile(owner, path)
  if (!file.isBinary) {
    return path.endsWith('.svg')
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(file.content)}`
      : null
  }
  return file.mimeType?.startsWith('image/') ? `data:${file.mimeType};base64,${file.content}` : null
}

/** A read-only image's preview, read once it nears the viewport; cached per file version. */
function FileThumbnail({
  owner,
  path,
  signature
}: {
  owner: ProjectFileOwner
  path: string | null
  signature: string
}): React.JSX.Element {
  const key = path ? `${path}|${signature}` : ''
  const [thumbnailRef, near] = useNearViewport()
  // Why: a multi-megabyte export would cost seconds on a slow link for a 64 px picture.
  const largeBytes = largeFileBytes(signature)
  const tooLarge = largeBytes !== null
  const [loaded, setLoaded] = useState<{ key: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!path || !near || tooLarge || thumbnails.has(key)) {
      return
    }
    let live = true
    void limitThumbnailRead(() => fileThumbnailUrl(owner, path))
      .catch(() => null)
      .then((url) => {
        thumbnails.set(key, url)
        if (live) {
          setLoaded({ key, url })
        }
      })
    return () => {
      live = false
    }
  }, [owner, path, key, near, tooLarge])
  if (largeBytes !== null) {
    return <FigureFileSizeTile bytes={largeBytes} className="h-16 w-full" />
  }
  const url = thumbnails.get(key) ?? (loaded?.key === key ? loaded.url : null)
  return <FigureThumbnailImage url={url} className="h-16 w-full" thumbnailRef={thumbnailRef} />
}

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
    <ResearchPlotListItem
      owner={owner}
      slug={slug}
      state={state}
      thumbnailRef={thumbnailRef}
      largePngBytes={plot.png ? largeFileBytes(pngSignature) : null}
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
            aria-label="Collapse figure list"
            title="Collapse to thumbnails"
            onClick={() => setFiguresListMode('strip')}
          >
            <PanelLeftClose aria-hidden />
          </Button>
        )}
      </div>
      {searchable ? (
        <div className="flex shrink-0 items-center gap-1 px-3 pb-2">
          <Input
            aria-label="Search figures"
            placeholder="Search figures"
            value={query}
            className="h-7 min-w-0 flex-1"
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label="Sort figures"
            value={sort}
            className="h-7 rounded-lg border border-border bg-background px-2 text-xs"
            onChange={(event) => setSort(event.target.value === 'name' ? 'name' : 'recent')}
          >
            <option value="recent">Recent</option>
            <option value="name">Name</option>
          </select>
        </div>
      ) : null}
      <div
        className={cn(
          'scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-3 pt-1 pb-3',
          wide
            ? 'grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] content-start gap-2'
            : 'flex flex-col gap-1'
        )}
      >
        {shown.map((entry) => (
          <FigureEntry
            key={entry.slug}
            props={props}
            figure={entry.figure}
            query={query}
            manuscriptText={text}
            actions={actions}
          />
        ))}
        {shownPlots.map((entry) => (
          <PlotEntry
            key={entry.slug}
            props={props}
            plot={entry.plot}
            manuscriptText={text}
            publisher={publisher}
          />
        ))}
        {listing.others.length ? (
          <p className="col-span-full mt-3 px-2 text-2xs font-medium text-muted-foreground">
            Other figures · read-only
          </p>
        ) : null}
        {listing.others.map((entry) => {
          const active = selected?.kind === 'file' && selected.name === entry.name
          return (
            <button
              key={entry.name}
              type="button"
              aria-current={active ? 'true' : undefined}
              aria-label={`Open ${entry.name}`}
              className={cn(
                'flex flex-col gap-2 rounded-lg p-2 text-left text-xs transition-colors duration-(--duration-fast) hover:bg-accent/70',
                active && 'bg-accent hover:bg-accent'
              )}
              onClick={() => onSelect({ kind: 'file', name: entry.name })}
            >
              {entry.kind === 'pdf' ? (
                <span className="flex h-16 w-full items-center justify-center rounded-lg border border-border">
                  <FileText className="size-5 text-muted-foreground" aria-hidden />
                </span>
              ) : (
                <FileThumbnail
                  owner={owner}
                  path={`${entry.folder}/${entry.name}`}
                  signature={signatures[`${entry.folder}/${entry.name}`] ?? ''}
                />
              )}
              <span className="truncate">{entry.name}</span>
            </button>
          )
        })}
        {listing.shadowed.map((entry) => (
          <p key={entry.slug} className="col-span-full px-2 py-1 text-2xs text-muted-foreground">
            {entry.folder}/{entry.slug}.excalidraw is left as it is:{' '}
            {folder ?? 'the figures folder'} has a figure with the same name.
          </p>
        ))}
        {!listing.figures.length && !listing.plots.length && !listing.others.length ? (
          <p className="col-span-full px-2 py-2 text-xs text-muted-foreground">
            {translate('research.figures.list.empty', 'No figures in {{folder}} yet.', {
              folder:
                folder ?? translate('research.figures.list.folderFallback', 'the figures folder')
            })}
          </p>
        ) : null}
      </div>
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
