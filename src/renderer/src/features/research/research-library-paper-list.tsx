import { useMemo, useState } from 'react'
import { MoreHorizontal, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { VirtualizedList } from '@/components/virtualized-list'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { ResearchSegmentedTrack, researchSegmentClass } from './research-segmented-track'
import type { LibraryPaper } from '../../../../shared/research/research-library'
import { useLibraryListState, type LibraryStatusFilter } from './research-library-list-state'
import { PaperMenuItems, type PaperMenuParts } from './research-library-paper-menu'
import { paperStatusLabel } from './research-library-paper-status'
import { removePapersWithUndo } from './research-library-remove'

export { paperStatusLabel }

const FILTERS: LibraryStatusFilter[] = ['all', 'unread', 'reading', 'read']

const CONTEXT_PARTS: PaperMenuParts = {
  Item: ContextMenuItem,
  Separator: ContextMenuSeparator,
  Shortcut: ContextMenuShortcut,
  Sub: ContextMenuSub,
  SubTrigger: ContextMenuSubTrigger,
  SubContent: ContextMenuSubContent
}

const DROPDOWN_PARTS: PaperMenuParts = {
  Item: DropdownMenuItem,
  Separator: DropdownMenuSeparator,
  Shortcut: DropdownMenuShortcut,
  Sub: DropdownMenuSub,
  SubTrigger: DropdownMenuSubTrigger,
  SubContent: DropdownMenuSubContent
}

function filterLabel(filter: LibraryStatusFilter): string {
  return filter === 'all' ? translate('research.library.list.all', 'All') : paperStatusLabel(filter)
}

/** A paper's status and facts, as small quiet tags under its title (lifted on the open row). */
const PAPER_TAG =
  'inline-flex h-5 items-center rounded-sm bg-muted px-2 group-data-[current=true]/paper:bg-background'

/** Newest additions first; edits never reorder the list under the cursor. */
export function newestFirst(a: LibraryPaper, b: LibraryPaper): number {
  return b.createdAt.localeCompare(a.createdAt)
}

function leadAuthor(authors: string | undefined): string | undefined {
  const names =
    authors
      ?.split(',')
      .map((name) => name.trim())
      .filter(Boolean) ?? []
  return names.length > 1
    ? translate('research.library.list.etAl', '{{author}} et al.', { author: names[0] })
    : names[0]
}

/** The papers a search and status filter leave, newest first. */
export function filterLibraryPapers(
  papers: readonly LibraryPaper[],
  query: string,
  filter: LibraryStatusFilter
): LibraryPaper[] {
  const normalized = query.trim().toLocaleLowerCase()
  return [...papers]
    .filter((paper) => filter === 'all' || paper.status === filter)
    .filter(
      (paper) =>
        !normalized ||
        [
          paper.title,
          paper.authors,
          paper.year?.toString(),
          paper.venue,
          paper.arxivId,
          paper.doi,
          paper.bibtexKey,
          paper.abstract,
          paper.notes,
          ...paper.tags
        ].some((value) => value?.toLocaleLowerCase().includes(normalized))
    )
    .sort(newestFirst)
}

function PaperRow({
  paper,
  current,
  highlightCount,
  serverReachable,
  onSelect,
  onEdit
}: {
  paper: LibraryPaper
  current: boolean
  highlightCount: number
  serverReachable: boolean
  onSelect: (paperId: string) => void
  onEdit: (paperId: string) => void
}): React.JSX.Element {
  const title = paper.title
  const citation =
    [leadAuthor(paper.authors), paper.year].filter(Boolean).join(' · ') ||
    translate('research.library.list.noCitation', 'Citation details missing')
  const menu = (parts: PaperMenuParts): React.JSX.Element => (
    <PaperMenuItems
      parts={parts}
      paper={paper}
      serverReachable={serverReachable}
      onOpen={() => onSelect(paper.id)}
      onEdit={() => onEdit(paper.id)}
    />
  )
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div data-current={current} className="group/paper relative mb-0.5">
          <button
            type="button"
            data-paper-row={paper.id}
            aria-current={current ? 'true' : undefined}
            className={cn(
              'block w-full rounded-lg px-3 py-3 text-left transition-colors duration-(--duration-fast) hover:bg-accent/70 focus-visible:outline-2 focus-visible:outline-ring',
              current && 'bg-accent hover:bg-accent'
            )}
            onClick={() => onSelect(paper.id)}
          >
            <span className="flex items-start gap-2">
              {paper.status === 'unread' ? (
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
              ) : null}
              <span
                className="line-clamp-2 text-[13px] leading-snug font-medium"
                title={title.length > 70 ? title : undefined}
              >
                {title}
              </span>
            </span>
            <span
              className="mt-1 block truncate text-xs text-muted-foreground"
              title={paper.authors}
            >
              {citation}
            </span>
            <span className="mt-2 flex flex-wrap gap-1 text-2xs leading-none text-muted-foreground">
              <span className={PAPER_TAG}>{paperStatusLabel(paper.status)}</span>
              {paper.arxivId ? <span className={PAPER_TAG}>arXiv</span> : null}
              {paper.pdfPath ? null : (
                <span className={PAPER_TAG}>
                  {translate('research.library.list.noPdf', 'No PDF')}
                </span>
              )}
              {highlightCount ? (
                <span className={PAPER_TAG}>
                  {translate('research.library.list.highlightCount', '{{count}} highlights', {
                    count: highlightCount,
                    defaultValue_one: '{{count}} highlight'
                  })}
                </span>
              ) : null}
            </span>
          </button>
          <span className="absolute top-2 right-2 opacity-0 transition-opacity duration-(--duration-fast) group-focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon-xs"
                  variant="secondary"
                  aria-label={translate(
                    'research.library.list.actionsFor',
                    'Actions for {{title}}',
                    {
                      title
                    }
                  )}
                >
                  <MoreHorizontal aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                {menu(DROPDOWN_PARTS)}
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-52">{menu(CONTEXT_PARTS)}</ContextMenuContent>
    </ContextMenu>
  )
}

/** Up and down move between papers without opening one; Delete removes the focused paper (Undo is offered). */
function handleListKeys(event: React.KeyboardEvent<HTMLDivElement>): void {
  const target = event.target
  if (!(target instanceof HTMLElement) || target.dataset.paperRow === undefined) {
    return
  }
  if (event.key === 'Delete' || (event.key === 'Backspace' && event.metaKey)) {
    event.preventDefault()
    void removePapersWithUndo([target.dataset.paperRow])
    return
  }
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
  if (!step) {
    return
  }
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-paper-row]')]
  const next = rows[rows.indexOf(target) + step]
  if (next) {
    event.preventDefault()
    next.focus()
  }
}

export function ResearchLibraryPaperList({
  papers,
  highlightCounts,
  selectedPaperId,
  serverReachable = true,
  onSelect,
  onEdit
}: {
  papers: readonly LibraryPaper[]
  highlightCounts: ReadonlyMap<string, number>
  selectedPaperId: string | null
  serverReachable?: boolean
  onSelect: (paperId: string) => void
  onEdit: (paperId: string) => void
}): React.JSX.Element {
  const query = useLibraryListState((state) => state.query)
  const filter = useLibraryListState((state) => state.filter)
  const setQuery = useLibraryListState((state) => state.setQuery)
  const setFilter = useLibraryListState((state) => state.setFilter)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const visiblePapers = useMemo(
    () => filterLibraryPapers(papers, query, filter),
    [papers, query, filter]
  )

  return (
    <aside
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      aria-label={translate('research.library.list.label', 'Saved papers')}
    >
      <div className="space-y-3 border-b border-border p-3">
        <label className="flex items-center gap-2">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.stopPropagation()
                setQuery('')
              }
            }}
            placeholder={translate(
              'research.library.list.searchPlaceholder',
              'Search title, notes, tags'
            )}
            aria-label={translate('research.library.list.search', 'Search papers')}
            className="h-8"
          />
        </label>
        <ResearchSegmentedTrack
          role="group"
          aria-label={translate('research.library.list.statusFilter', 'Reading status filter')}
          className="w-full"
        >
          {FILTERS.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-pressed={filter === entry}
              data-state={filter === entry ? 'active' : 'inactive'}
              className={researchSegmentClass(filter === entry, 'flex-1 px-2')}
              onClick={() => setFilter(entry)}
            >
              {filterLabel(entry)}
            </button>
          ))}
        </ResearchSegmentedTrack>
      </div>
      <div
        ref={setScroller}
        className="scrollbar-sleek min-h-0 flex-1 overflow-auto p-2"
        onKeyDown={handleListKeys}
      >
        {visiblePapers.length ? (
          <VirtualizedList
            rows={visiblePapers}
            getRowKey={(paper) => paper.id}
            scrollElement={scroller}
            estimateRowHeightPx={92}
            renderRow={(paper) => (
              <PaperRow
                key={paper.id}
                paper={paper}
                current={paper.id === selectedPaperId}
                highlightCount={highlightCounts.get(paper.id) ?? 0}
                serverReachable={serverReachable}
                onSelect={onSelect}
                onEdit={onEdit}
              />
            )}
          />
        ) : (
          <p className="px-3 py-4 text-sm text-muted-foreground">
            {papers.length
              ? translate('research.library.list.noMatch', 'No papers match.')
              : translate('research.library.list.empty', 'No papers yet.')}
          </p>
        )}
      </div>
    </aside>
  )
}
