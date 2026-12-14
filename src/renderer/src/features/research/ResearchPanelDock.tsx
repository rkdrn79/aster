import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Columns2,
  Maximize2,
  MoreHorizontal,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import {
  MAX_RESEARCH_PANEL_COLUMNS,
  type ResearchPanelColumn,
  type ResearchPanelDockLayout
} from './research-panel-dock-layout'
import {
  activateResearchPanel,
  closeResearchPanel,
  moveResearchPanelToNeighbour,
  moveResearchPanelToNewColumn,
  resizeResearchPanelColumns
} from './research-panel-dock-store'
import { openResearchView } from './research-navigation'
import { researchPanelFullPage } from './research-panel-full-page'
import { RESEARCH_PANEL_ICONS, researchPanelLabel } from './research-panel-kinds'
import { useResearchRecords } from './research-records-store'
import { ResearchPanelContent } from './ResearchPanelContent'

/** The narrowest a panel column gets; below it a panel's own layout stops working. */
export const MIN_COLUMN_PX = 240
/** The gap between two columns, which is also the drag handle. */
const COLUMN_HANDLE_PX = 8
/** The dock's own inset (`p-2` on both sides). */
const DOCK_PADDING_PX = 16
const KEY_STEP = 0.1

/** The dock width at which every column gets its minimum; narrower, the dock scrolls sideways. */
export function researchPanelDockMinWidth(columnCount: number): number {
  const count = Math.max(1, columnCount)
  return count * MIN_COLUMN_PX + (count - 1) * COLUMN_HANDLE_PX + DOCK_PADDING_PX
}

/** What the columns share: the dock without its inset and the handles between them. */
function columnsWidthOf(dockWidth: number, columnCount: number): number {
  return Math.max(1, dockWidth - DOCK_PADDING_PX - Math.max(0, columnCount - 1) * COLUMN_HANDLE_PX)
}

type ColumnProps = {
  column: ResearchPanelColumn
  layout: ResearchPanelDockLayout
  projectKey: string
  position: number
  weight: number
  active: boolean
  mounted: ReadonlySet<string>
}

function ResearchPanelColumnView({
  column,
  layout,
  projectKey,
  position,
  weight,
  active,
  mounted
}: ColumnProps): React.JSX.Element {
  const options = { projectKey }
  const shown = layout.panels[column.activeId]
  const experiments = useResearchRecords((state) => state.document?.experiments)
  const canSplit = column.panelIds.length > 1 && layout.columns.length < MAX_RESEARCH_PANEL_COLUMNS
  return (
    <section
      data-research-panel-column={column.id}
      data-focused={layout.focusedColumnId === column.id ? 'true' : undefined}
      className="flex flex-col overflow-hidden rounded-sm bg-background"
      // Why a real minimum: weights only share the room; a column never gets narrower than its panel can lay out in.
      style={{ flexGrow: weight, flexShrink: 1, flexBasis: 0, minWidth: MIN_COLUMN_PX }}
      onPointerDownCapture={() => {
        if (layout.focusedColumnId !== column.id) {
          activateResearchPanel(column.activeId, options)
        }
      }}
    >
      <div className="flex h-10 shrink-0 items-center gap-1 px-2">
        <div
          role="tablist"
          aria-label={translate('research.panels.tabsLabel', 'Panels')}
          className="scrollbar-none flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
        >
          {column.panelIds.map((id) => {
            const panel = layout.panels[id]
            if (!panel) {
              return null
            }
            const Icon = RESEARCH_PANEL_ICONS[panel.kind]
            // Why the Experiment's own name: the tree row it came from says that name.
            const label =
              (panel.kind === 'experiment' && panel.target
                ? experiments?.find((experiment) => experiment.id === panel.target)?.name
                : undefined) ?? researchPanelLabel(panel.kind)
            const selected = id === column.activeId
            return (
              <div
                key={id}
                className={cn(
                  'group/panel-tab flex h-7 shrink-0 items-center rounded-md transition-colors duration-(--duration-fast)',
                  selected
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:bg-accent/60'
                )}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`research-panel-${id}`}
                  className="flex h-7 items-center gap-2 rounded-md pr-1 pl-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => activateResearchPanel(id, options)}
                >
                  <Icon aria-hidden className="size-4" />
                  <span className="max-w-40 truncate">{label}</span>
                </button>
                <button
                  type="button"
                  aria-label={translate('research.panels.close', 'Close {{panel}}', {
                    panel: label
                  })}
                  title={translate('research.panels.close', 'Close {{panel}}', { panel: label })}
                  className={cn(
                    'mr-1 flex size-5 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-foreground/8 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring',
                    selected ? 'opacity-100' : 'opacity-0 group-hover/panel-tab:opacity-100'
                  )}
                  onClick={() => closeResearchPanel(id, options)}
                >
                  <X aria-hidden className="size-3.5" />
                </button>
              </div>
            )
          })}
        </div>
        {shown ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={translate('research.panels.options', 'Panel options')}
              >
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem
                onSelect={() => openResearchView(researchPanelFullPage(shown.kind))}
              >
                <Maximize2 aria-hidden />
                {translate('research.panels.openFullPage', 'Open full page')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={!canSplit}
                onSelect={() => moveResearchPanelToNewColumn(shown.id, options)}
              >
                <Columns2 aria-hidden />
                {translate('research.panels.openBeside', 'Open beside')}
              </DropdownMenuItem>
              {position > 0 ? (
                <DropdownMenuItem
                  onSelect={() => moveResearchPanelToNeighbour(shown.id, -1, options)}
                >
                  <ArrowLeftToLine aria-hidden />
                  {translate('research.panels.moveLeft', 'Move to the left column')}
                </DropdownMenuItem>
              ) : null}
              {position < layout.columns.length - 1 ? (
                <DropdownMenuItem
                  onSelect={() => moveResearchPanelToNeighbour(shown.id, 1, options)}
                >
                  <ArrowRightToLine aria-hidden />
                  {translate('research.panels.moveRight', 'Move to the right column')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => closeResearchPanel(shown.id, options)}>
                <X aria-hidden />
                {translate('research.panels.closePanel', 'Close panel')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">
        {column.panelIds.map((id) => {
          const panel = layout.panels[id]
          const visible = id === column.activeId
          return panel ? (
            <ResearchPanelContent
              key={id}
              panel={panel}
              visible={active && visible}
              mounted={visible || mounted.has(id)}
            />
          ) : null
        })}
      </div>
    </section>
  )
}

/** The gap between two columns, which drags or arrow-keys their share of the dock's width. */
function ColumnResizeHandle({
  index,
  weights,
  containerRef,
  onDraft,
  onCommit
}: {
  index: number
  weights: readonly number[]
  containerRef: React.RefObject<HTMLDivElement | null>
  onDraft: (weights: number[] | null) => void
  onCommit: (weights: number[]) => void
}): React.JSX.Element {
  const [dragging, setDragging] = useState(false)

  function shifted(deltaShare: number): number[] {
    const next = [...weights]
    const pair = next[index - 1] + next[index]
    const total = next.reduce((sum, weight) => sum + weight, 0)
    const width = containerRef.current?.getBoundingClientRect().width ?? 0
    const columnsWidth = columnsWidthOf(width, next.length)
    const minShare =
      width > 0 ? Math.min(pair / 2, (MIN_COLUMN_PX / columnsWidth) * total) : pair * 0.2
    const left = Math.min(pair - minShare, Math.max(minShare, next[index - 1] + deltaShare * total))
    next[index - 1] = left
    next[index] = pair - left
    return next
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={translate('research.panels.resizeColumns', 'Resize panel columns')}
      tabIndex={0}
      className="group relative w-2 shrink-0 cursor-col-resize outline-none"
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return
        }
        event.preventDefault()
        const handle = event.currentTarget
        handle.setPointerCapture?.(event.pointerId)
        const startX = event.clientX
        const width = containerRef.current?.getBoundingClientRect().width ?? 0
        const columnsWidth = columnsWidthOf(width, weights.length)
        let draft: number[] = [...weights]
        setDragging(true)
        const move = (moved: PointerEvent): void => {
          draft = width > 0 ? shifted((moved.clientX - startX) / columnsWidth) : draft
          onDraft(draft)
        }
        const end = (): void => {
          handle.removeEventListener('pointermove', move)
          handle.removeEventListener('pointerup', end)
          handle.removeEventListener('pointercancel', end)
          setDragging(false)
          onDraft(null)
          onCommit(draft)
        }
        handle.addEventListener('pointermove', move)
        handle.addEventListener('pointerup', end)
        handle.addEventListener('pointercancel', end)
      }}
      onKeyDown={(event) => {
        const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
        if (direction === 0) {
          return
        }
        event.preventDefault()
        onCommit(shifted((direction * KEY_STEP) / Math.max(1, weights.length)))
      }}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-2 left-1/2 w-px -translate-x-1/2 transition-colors duration-(--duration-fast) group-hover:bg-ring group-focus-visible:bg-ring',
          dragging ? 'bg-ring' : 'bg-transparent'
        )}
      />
    </div>
  )
}

/**
 * The panels beside the hub chat: columns of tabs on a stepped well, each panel an inset surface.
 * Only the person arranges it; the agent can link to a panel but never opens one.
 */
export function ResearchPanelDock({
  projectKey,
  layout,
  active = true
}: {
  projectKey: string
  layout: ResearchPanelDockLayout
  /** The hub is on screen, so its shown panels run. */
  active?: boolean
}): React.JSX.Element | null {
  const containerRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState<ReadonlySet<string>>(() => new Set())
  const [draft, setDraft] = useState<number[] | null>(null)
  const visibleKey = layout.columns.map((column) => column.activeId).join('|')
  useEffect(() => {
    const visible = visibleKey ? visibleKey.split('|') : []
    setMounted((current) => {
      const live = [...current].filter((id) => id in layout.panels)
      const next = new Set([...live, ...visible])
      return next.size === current.size && visible.every((id) => current.has(id)) ? current : next
    })
  }, [visibleKey, layout.panels])
  if (layout.columns.length === 0) {
    return null
  }
  const weights =
    draft && draft.length === layout.columns.length
      ? draft
      : layout.columns.map((column) => column.weight)
  return (
    <div
      ref={containerRef}
      data-research-panel-dock=""
      // Why scrolls: when the columns cannot all keep their minimum they sit side by side and the dock scrolls, instead of crushing each panel.
      className="scrollbar-sleek flex min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-hidden bg-muted/50 p-2"
    >
      {layout.columns.map((column, index) => (
        <div key={column.id} className="contents">
          {index > 0 ? (
            <ColumnResizeHandle
              index={index}
              weights={weights}
              containerRef={containerRef}
              onDraft={setDraft}
              onCommit={(next) => resizeResearchPanelColumns(next, { projectKey })}
            />
          ) : null}
          <ResearchPanelColumnView
            column={column}
            layout={layout}
            projectKey={projectKey}
            position={index}
            weight={weights[index]}
            active={active}
            mounted={mounted}
          />
        </div>
      ))}
    </div>
  )
}
