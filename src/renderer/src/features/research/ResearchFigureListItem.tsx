import { useState, type ReactNode } from 'react'
import { Check, Loader2, MoreHorizontal, Shapes } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { figureScriptExists } from './research-figure-file-actions'
import type { FigureListMeta } from './research-figure-list-meta'
import type { FigureExportState } from './research-figure-list-model'
import { useFigureRenameBlocked } from './research-figure-rename-guard'
import type { FigurePaperState } from '../../../../research-harness/research-figures-locations.mjs'
import { useFigureAgentEditing } from './research-figure-turn'
import type { ProjectFileOwner } from './research-project-files'
import { useFigureDownloadItems } from './ResearchFigureDownloadMenu'
import { figureDragFile, useDragOut, type DragOutProps } from './research-drag-out'
import {
  CONTEXT_MENU_PARTS,
  DROPDOWN_MENU_PARTS,
  FigureMenuItems,
  type FigureItemAction
} from './ResearchFigureItemMenuItems'

export type { FigureItemAction } from './ResearchFigureItemMenuItems'

export function FigureThumbnailImage({
  url,
  className,
  icon: Placeholder = Shapes,
  thumbnailRef,
  dragOut
}: {
  url: string | null | undefined
  className?: string
  /** Shown while there is no picture (a plot not run yet shows a chart). */
  icon?: typeof Shapes
  /** Watches the thumbnail's place, so its picture is read only once it nears the viewport. */
  thumbnailRef?: (element: Element | null) => void
  /** Makes the picture draggable out of the window, into Finder or another app. */
  dragOut?: DragOutProps
}): React.JSX.Element {
  return (
    <span
      ref={thumbnailRef}
      {...dragOut}
      className={cn(
        'flex items-center justify-center overflow-hidden rounded-lg border border-border bg-white transition-[border-color,box-shadow] duration-(--duration-fast)',
        className
      )}
    >
      {url ? (
        <img src={url} alt="" decoding="async" className="max-h-full max-w-full object-contain" />
      ) : (
        <Placeholder className="size-4 text-muted-foreground/60" aria-hidden />
      )}
    </span>
  )
}

/** A list entry's quiet status line item; `warn` adds a small dot. */
export function FigureListBadge({
  tone,
  children
}: {
  tone: 'ok' | 'busy' | 'warn'
  children: ReactNode
}): React.JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex h-4 items-center gap-1 text-2xs leading-none',
        tone === 'ok' && 'text-muted-foreground',
        tone === 'busy' && 'text-foreground',
        tone === 'warn' && 'text-muted-foreground'
      )}
    >
      {tone === 'warn' ? (
        <span className="size-1.5 shrink-0 rounded-full bg-status-warning" aria-hidden />
      ) : null}
      {children}
    </span>
  )
}

/** The badge for a paper copy that needs an update; null when it is fine. */
export function figurePaperIssue(paperState: FigurePaperState): string | null {
  return paperState === 'outdated'
    ? translate('research.figures.badge.paperOutdated', 'Paper copy outdated')
    : paperState === 'missing'
      ? translate('research.figures.badge.paperMissing', 'Paper copy missing')
      : null
}

/** One editable figure: thumbnail, human title over its file name, badges, and its menus. */
export function ResearchFigureListItem({
  owner,
  folder,
  slug,
  meta,
  thumbnailRef,
  active,
  usages,
  exportState,
  paperState,
  updatingPaper,
  onSelect,
  onAction,
  onUpdatePaper
}: {
  owner: ProjectFileOwner
  folder: string | null
  slug: string
  meta: FigureListMeta | null
  thumbnailRef?: (element: Element | null) => void
  active: boolean
  /** Manuscript lines that include it. */
  usages: readonly number[]
  exportState: FigureExportState
  paperState: FigurePaperState
  updatingPaper: boolean
  onSelect: () => void
  onAction: (action: FigureItemAction) => void
  onUpdatePaper: () => void
}): React.JSX.Element {
  const editing = useFigureAgentEditing(owner, slug)
  const renameBlocked = useFigureRenameBlocked(owner, slug)
  const [hasScript, setHasScript] = useState<boolean | null>(null)
  const title = meta?.title ?? slug
  const paperIssue = figurePaperIssue(paperState)
  const downloads = useFigureDownloadItems(owner, { kind: 'figure', folder: folder ?? '', slug })
  const dragOut = useDragOut(owner, `${folder}/${slug}|${exportState}`, () =>
    folder ? figureDragFile(owner, { kind: 'figure', folder, slug }) : Promise.resolve(null)
  )
  // Why on the row's button: the key belongs to the row that has focus, not to its open menus.
  const onRowKey = (event: React.KeyboardEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
      return
    }
    if (event.key === 'F2' && !renameBlocked) {
      event.preventDefault()
      onAction('rename')
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      onAction('delete')
    }
  }
  const checkScript = (open: boolean): void => {
    if (open && folder) {
      void figureScriptExists(owner, { folder, slug }).then(setHasScript)
      downloads.load(true)
    }
  }
  return (
    <ContextMenu onOpenChange={checkScript}>
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            'group relative flex flex-col gap-2 rounded-lg p-2 text-xs transition-colors duration-(--duration-fast) hover:bg-accent/70',
            active && 'bg-accent hover:bg-accent'
          )}
        >
          <button
            type="button"
            aria-current={active ? 'true' : undefined}
            aria-label={translate('research.figures.list.openFigure', 'Open figure {{title}}', {
              title
            })}
            aria-keyshortcuts="F2 Delete"
            data-figure-row=""
            className="flex flex-col gap-2 rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
            onClick={onSelect}
            onKeyDown={onRowKey}
          >
            <FigureThumbnailImage
              url={meta?.thumbnail}
              thumbnailRef={thumbnailRef}
              dragOut={dragOut}
              className={cn('h-16 w-full', active && 'border-foreground/25 shadow-raised')}
            />
            <span className="flex min-w-0 flex-col px-0.5">
              <span className="truncate text-[13px] leading-snug font-medium" title={title}>
                {title}
              </span>
              {meta?.title ? (
                <span className="truncate text-xs text-muted-foreground">{slug}</span>
              ) : null}
            </span>
          </button>
          {usages.length || editing || exportState !== 'fresh' || paperIssue ? (
            <span className="flex flex-wrap gap-1 px-0.5">
              {usages.length ? (
                <FigureListBadge tone="ok">
                  <Check className="size-4" aria-hidden />{' '}
                  {translate('research.figures.badge.inPaper', 'In paper')}
                </FigureListBadge>
              ) : null}
              {editing ? (
                <FigureListBadge tone="busy">
                  <Loader2 className="size-4 animate-spin" aria-hidden />{' '}
                  {translate('research.figures.badge.agentEditing', 'Agent editing')}
                </FigureListBadge>
              ) : null}
              {exportState === 'outdated' ? (
                <FigureListBadge tone="warn">
                  {translate('research.figures.badge.exportOutdated', 'Export outdated')}
                </FigureListBadge>
              ) : null}
              {exportState === 'missing' ? (
                <FigureListBadge tone="warn">
                  {translate('research.figures.badge.notExported', 'Not exported')}
                </FigureListBadge>
              ) : null}
              {paperIssue ? <FigureListBadge tone="warn">{paperIssue}</FigureListBadge> : null}
            </span>
          ) : null}
          {paperIssue ? (
            <Button
              size="xs"
              variant="outline"
              className="ml-0.5 self-start"
              aria-label={translate(
                'research.figures.list.updateInPaperFor',
                'Update {{title}} in paper',
                {
                  title
                }
              )}
              disabled={updatingPaper}
              onClick={onUpdatePaper}
            >
              {updatingPaper
                ? translate('research.figures.list.updating', 'Updating…')
                : translate('research.figures.list.updateInPaper', 'Update in paper')}
            </Button>
          ) : null}
          <span className="absolute top-3 right-3 opacity-0 transition-opacity duration-(--duration-fast) group-focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100">
            <DropdownMenu onOpenChange={checkScript}>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon-xs"
                  variant="secondary"
                  aria-label={translate(
                    'research.figures.list.actionsFor',
                    'Actions for {{title}}',
                    {
                      title
                    }
                  )}
                  title={translate('research.figures.list.actions', 'Figure actions')}
                >
                  <MoreHorizontal aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                <FigureMenuItems
                  parts={DROPDOWN_MENU_PARTS}
                  owner={owner}
                  folder={folder}
                  slug={slug}
                  downloads={downloads.items}
                  hasScript={hasScript}
                  renameBlocked={renameBlocked}
                  canAdopt={paperState === 'beside'}
                  onAction={onAction}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        <FigureMenuItems
          parts={CONTEXT_MENU_PARTS}
          owner={owner}
          folder={folder}
          slug={slug}
          downloads={downloads.items}
          hasScript={hasScript}
          renameBlocked={renameBlocked}
          canAdopt={paperState === 'beside'}
          onAction={onAction}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}
