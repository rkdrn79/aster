import { getPinchZoomFactor, shouldHandleImageZoomWheel } from './image-viewer-zoom'

export type PdfScalePreference = 'page-width' | number

export function clampPdfScale(scale: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, scale))
}

/** Zoom used while a fit-to-width preference has no pane width to fit (hidden or collapsed pane). */
export const PDF_FALLBACK_SCALE = 1

/** Below this width (px) the pane is hidden or collapsed: a fit would give a zero or tiny zoom. */
export const PDF_MIN_FIT_WIDTH = 40

/** Whether a pane of this width can be fitted; a hidden (`display: none`) pane measures 0. */
export function isPdfFitMeasurable(width: number | undefined): boolean {
  return width === undefined || (Number.isFinite(width) && width >= PDF_MIN_FIT_WIDTH)
}

/**
 * Apply a stored zoom preference after pdf.js loads a (re)document. Returns false when a
 * fit-to-width preference could not be fitted because the pane has no width right now: the
 * viewer then shows a fallback zoom and the caller must fit again once the pane is measurable.
 */
export function applyPdfScalePreference(
  viewer: {
    currentScale: number
    currentScaleValue: string
    /** pdf.js scroll container; its width is what fit-to-width divides by. */
    container?: { clientWidth: number }
  },
  preference: PdfScalePreference,
  bounds: { min: number; max: number }
): boolean {
  if (typeof preference === 'number') {
    viewer.currentScale = clampPdfScale(preference, bounds.min, bounds.max)
    return true
  }
  if (!isPdfFitMeasurable(viewer.container?.clientWidth)) {
    // Why: pdf.js would fit a 0-wide pane to a 0 scale and keep it until the next resize.
    viewer.currentScale = clampPdfScale(PDF_FALLBACK_SCALE, bounds.min, bounds.max)
    return false
  }
  viewer.currentScaleValue = 'page-width'
  return true
}

/** Zoom in/out while recording the resulting absolute scale preference. */
export function stepPdfScalePreference(
  currentScale: number,
  direction: 'in' | 'out',
  bounds: { min: number; max: number; step: number }
): { scale: number; preference: number } {
  const next =
    direction === 'in'
      ? clampPdfScale(currentScale * bounds.step, bounds.min, bounds.max)
      : clampPdfScale(currentScale / bounds.step, bounds.min, bounds.max)
  return { scale: next, preference: next }
}

type PdfWheelZoomEvent = Pick<
  WheelEvent,
  'ctrlKey' | 'deltaY' | 'deltaMode' | 'clientX' | 'clientY' | 'preventDefault'
>

/** Ctrl-wheel / trackpad-pinch zoom that keeps the content under the pointer in place. */
export function zoomPdfViewerWithWheel(
  viewer: {
    currentScale: number
    container: {
      scrollLeft: number
      scrollTop: number
      getBoundingClientRect: () => { left: number; top: number }
    }
    update: () => void
  },
  event: PdfWheelZoomEvent,
  bounds: { min: number; max: number }
): number | null {
  if (!shouldHandleImageZoomWheel(event)) {
    return null
  }
  event.preventDefault()
  const previous = viewer.currentScale
  const next = clampPdfScale(
    previous * getPinchZoomFactor(event.deltaY, event.deltaMode),
    bounds.min,
    bounds.max
  )
  if (next === previous) {
    return null
  }
  const { container } = viewer
  const rect = container.getBoundingClientRect()
  // Why: an absolute scale avoids updateScale's 0.01 rounding, which swallows slow pinches.
  viewer.currentScale = next
  // Why: pdf.js keeps the viewport's top-left fixed, so shift by the pointer's grown offset.
  const growth = next / previous - 1
  container.scrollLeft += (event.clientX - rect.left) * growth
  container.scrollTop += (event.clientY - rect.top) * growth
  // Why: pdf.js re-reads its location on the next frame; a faster pinch event would anchor to the old one.
  viewer.update()
  return next
}
