/** How far the pointer must travel from the grip before a press becomes a drag. */
export const RESEARCH_ORDER_DRAG_THRESHOLD_PX = 5

export function researchOrderDragStarted(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= RESEARCH_ORDER_DRAG_THRESHOLD_PX
}

/** One movable row's box on screen; `mid` is the middle of its own row, not of what is under it. */
export type ResearchOrderBox = { top: number; bottom: number; mid: number }

/**
 * The gap a pointer at `y` is over: 0 is above the first box, `boxes.length` below the last. A
 * box counts as passed once the pointer is below the middle of its own row.
 */
export function researchOrderGapAt(boxes: readonly ResearchOrderBox[], y: number): number {
  return boxes.filter((box) => box.mid < y).length
}

/** Where the drop line sits for a gap: on the top edge of the box below it, else under the last. */
export function researchOrderLineY(boxes: readonly ResearchOrderBox[], gap: number): number | null {
  if (boxes.length === 0) {
    return null
  }
  return gap < boxes.length ? boxes[gap].top : (boxes.at(-1)?.bottom ?? null)
}

/** A drop on the gap above or below the row itself changes nothing, so it shows no line. */
export function researchOrderGapIsStay(from: number, gap: number): boolean {
  return gap === from || gap === from + 1
}
