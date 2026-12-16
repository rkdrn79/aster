import { PAGE_FRAME_ID } from '../../../../research-harness/research-figures-model.mjs'

export type CanvasDragFormat = 'png' | 'svg'

export type CanvasDragChoice = {
  format: CanvasDragFormat
  /** The selected elements alone; false drags the whole page. */
  selectionOnly: boolean
  fileName: string
  /** Changes whenever what the drag would carry does (the scene, the selection, the format). */
  key: string
}

/** The PNG's resolution: the same as Copy PNG, enough for slides and chat. */
export const CANVAS_DRAG_DPI = 300

/**
 * What dragging out of the open figure carries: the selection when there is one (the page frame
 * alone counts as none), else the whole page; a PNG, or the SVG with Option held. Named like
 * Export's files: `<slug>.png`, `<slug>-selection.svg`.
 */
export function canvasDragChoice(input: {
  slug: string
  selectedIds: readonly string[]
  altKey: boolean
  sceneVersion: number
}): CanvasDragChoice {
  const selected = input.selectedIds.filter((id) => id !== PAGE_FRAME_ID).sort()
  const selectionOnly = selected.length > 0
  const format: CanvasDragFormat = input.altKey ? 'svg' : 'png'
  const fileName = `${input.slug}${selectionOnly ? '-selection' : ''}.${format}`
  const what = selectionOnly ? selected.join(',') : 'page'
  return {
    format,
    selectionOnly,
    fileName,
    key: `${input.slug}|${format}|${what}|${input.sceneVersion}`
  }
}
