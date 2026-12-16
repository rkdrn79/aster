// The figure list as rows for windowing: a long list mounts only what is near the viewport, and
// in the wide grid the rows are packed into lines of as many cards as the width holds.
import { VIRTUALIZED_LIST_MIN_ROWS } from '@/components/virtualized-list'
import type {
  FigureListing,
  ListedFigure,
  ListedPlot
} from '../../../../research-harness/research-figures-locations.mjs'

export type FigureListRow =
  | { kind: 'figure'; key: string; figure: ListedFigure }
  | { kind: 'plot'; key: string; plot: ListedPlot }
  | { kind: 'others-heading'; key: string }
  | { kind: 'other'; key: string; entry: FigureListing['others'][number] }
  | { kind: 'shadowed'; key: string; entry: FigureListing['shadowed'][number] }

/** Figures, then plots, then the read-only files under their heading, then the shadowed notes. */
export function figureListRows(input: {
  figures: readonly ListedFigure[]
  plots: readonly ListedPlot[]
  others: FigureListing['others']
  shadowed: FigureListing['shadowed']
}): FigureListRow[] {
  return [
    ...input.figures.map((figure) => ({
      kind: 'figure' as const,
      key: `figure:${figure.slug}`,
      figure
    })),
    ...input.plots.map((plot) => ({ kind: 'plot' as const, key: `plot:${plot.slug}`, plot })),
    ...(input.others.length ? [{ kind: 'others-heading' as const, key: 'others-heading' }] : []),
    ...input.others.map((entry) => ({
      kind: 'other' as const,
      key: `other:${entry.folder}/${entry.name}`,
      entry
    })),
    ...input.shadowed.map((entry) => ({
      kind: 'shadowed' as const,
      key: `shadowed:${entry.folder}/${entry.slug}`,
      entry
    }))
  ]
}

/**
 * Windowing pays off from the app's usual 50 entries. Not while searching: a title is read only
 * once its entry is mounted, so a search mounts every entry it may match anyway.
 */
export function windowsFigureList(entries: number, searching: boolean): boolean {
  return entries >= VIRTUALIZED_LIST_MIN_ROWS && !searching
}

/** A heading or a note spans the whole width, so it stands on a line of its own. */
function fullWidth(row: FigureListRow): boolean {
  return row.kind === 'others-heading' || row.kind === 'shadowed'
}

/** Rows packed into lines of `columns` cards; a full-width row ends the line before it. */
export function figureListLines(
  rows: readonly FigureListRow[],
  columns: number
): FigureListRow[][] {
  const lines: FigureListRow[][] = []
  let line: FigureListRow[] = []
  for (const row of rows) {
    if (fullWidth(row) || line.length >= Math.max(1, columns)) {
      if (line.length) {
        lines.push(line)
      }
      line = []
    }
    if (fullWidth(row)) {
      lines.push([row])
    } else {
      line.push(row)
    }
  }
  if (line.length) {
    lines.push(line)
  }
  return lines
}

/** The wide grid's cards: at least 13rem each with an 0.5rem gap, as `auto-fill` lays them out. */
export function figureGridColumns(width: number, remPx = 16): number {
  const card = 13 * remPx
  const gap = 0.5 * remPx
  return Math.max(1, Math.floor((width + gap) / (card + gap)))
}

type Box = { top: number; left: number; right: number }

/**
 * Where an arrow key goes from entry `from`: Left and Right step through the list; Up and Down
 * go to the nearest line above or below and the entry closest across (a list is one column).
 */
export function walkFigureList(boxes: readonly Box[], from: number, key: string): number | null {
  if (key === 'ArrowRight' || key === 'ArrowLeft') {
    const next = from + (key === 'ArrowRight' ? 1 : -1)
    return next >= 0 && next < boxes.length ? next : null
  }
  const here = boxes[from]
  if (!here || (key !== 'ArrowDown' && key !== 'ArrowUp')) {
    return null
  }
  const down = key === 'ArrowDown'
  const beyond = boxes
    .map((box, index) => ({ box, index }))
    .filter(({ box }) => (down ? box.top > here.top + 1 : box.top < here.top - 1))
  if (!beyond.length) {
    return null
  }
  const tops = beyond.map(({ box }) => box.top)
  const lineTop = down ? Math.min(...tops) : Math.max(...tops)
  const centre = (box: Box): number => (box.left + box.right) / 2
  const across = (box: Box): number => Math.abs(centre(box) - centre(here))
  const line = beyond.filter(({ box }) => Math.abs(box.top - lineTop) <= 1)
  return line.reduce((best, entry) => (across(entry.box) < across(best.box) ? entry : best)).index
}
