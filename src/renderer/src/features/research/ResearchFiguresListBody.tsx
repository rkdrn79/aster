import { useLayoutEffect, useMemo, useState } from 'react'
import { VirtualizedList } from '@/components/virtualized-list'
import { cn } from '@/lib/utils'
import {
  figureGridColumns,
  figureListLines,
  walkFigureList,
  type FigureListRow
} from './research-figure-list-rows'

/** How many cards a line of the wide grid holds at the scroller's width now. */
function useGridColumns(scroller: HTMLElement | null, active: boolean): number {
  const [columns, setColumns] = useState(1)
  useLayoutEffect(() => {
    if (!scroller || !active) {
      return
    }
    const measure = (): void => {
      const style = getComputedStyle(scroller)
      const padding =
        (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      setColumns(figureGridColumns(scroller.clientWidth - padding, rem))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [scroller, active])
  return columns
}

/** Arrow keys walk the entries (focus scrolls the next one in, so a windowed list mounts it). */
function walkEntries(event: React.KeyboardEvent<HTMLDivElement>): void {
  const target = event.target
  if (
    !(target instanceof HTMLElement) ||
    target.dataset.figureRow === undefined ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey
  ) {
    return
  }
  const entries = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-figure-row]')]
  const next = walkFigureList(
    entries.map((entry) => entry.getBoundingClientRect()),
    entries.indexOf(target),
    event.key
  )
  if (next !== null) {
    event.preventDefault()
    entries[next]?.focus()
  }
}

/**
 * The figure list's scroller. A short list (or a search) mounts every entry in a column or the
 * wide grid; a long one goes through `VirtualizedList`, packed into lines of cards when wide.
 */
export function ResearchFiguresListBody({
  rows,
  wide,
  windowed,
  renderRow,
  children
}: {
  rows: readonly FigureListRow[]
  wide: boolean
  windowed: boolean
  renderRow: (row: FigureListRow) => React.ReactNode
  /** Shown after the rows when the list is not windowed (the empty state). */
  children?: React.ReactNode
}): React.JSX.Element {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const columns = useGridColumns(scroller, wide && windowed)
  const lines = useMemo(
    () => (windowed ? figureListLines(rows, wide ? columns : 1) : []),
    [rows, wide, columns, windowed]
  )
  return (
    <div
      ref={setScroller}
      data-figure-list-windowed={windowed ? '' : undefined}
      className={cn(
        'scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-3 pt-1 pb-3',
        windowed
          ? null
          : wide
            ? 'grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] content-start gap-2'
            : 'flex flex-col gap-1'
      )}
      onKeyDown={walkEntries}
    >
      {windowed ? (
        <VirtualizedList
          rows={lines}
          getRowKey={(line) => line[0]?.key ?? ''}
          scrollElement={scroller}
          estimateRowHeightPx={wide ? 144 : 128}
          minRows={0}
          renderRow={(line) => (
            <div
              className={wide ? 'grid gap-2 pb-2' : 'flex flex-col pb-1'}
              style={
                wide ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined
              }
            >
              {line.map(renderRow)}
            </div>
          )}
        />
      ) : (
        <>
          {rows.map(renderRow)}
          {children}
        </>
      )}
    </div>
  )
}
