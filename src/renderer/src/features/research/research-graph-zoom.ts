import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** How far a graph zooms out (to see all of a big one) and in (to read a node). */
export const GRAPH_ZOOM_MIN = 0.4
export const GRAPH_ZOOM_MAX = 1.6
const STEP = 1.2
/** A layer's width and the gap between layers, the same numbers the panel lays them out with. */
const LAYER_WIDTH_PX = 176
const LAYER_GAP_PX = 12
const SIDE_PADDING_PX = 32

export function clampGraphZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return 1
  }
  return Math.round(Math.min(GRAPH_ZOOM_MAX, Math.max(GRAPH_ZOOM_MIN, zoom)) * 100) / 100
}

/** One zoom step in or out. */
export function stepGraphZoom(zoom: number, direction: 1 | -1): number {
  return clampGraphZoom(direction === 1 ? zoom * STEP : zoom / STEP)
}

/** A pinch or Ctrl-wheel: `deltaY` in pixels, up (negative) zooms in. */
export function wheelGraphZoom(zoom: number, deltaY: number): number {
  return clampGraphZoom(zoom * Math.exp(-deltaY * 0.01))
}

/** The width the layers take at 100%. */
export function graphContentWidth(layerCount: number): number {
  const count = Math.max(1, layerCount)
  return count * LAYER_WIDTH_PX + (count - 1) * LAYER_GAP_PX + SIDE_PADDING_PX
}

/** The zoom at which every layer fits the view's width; never past 100%, so a small graph stays put. */
export function fitGraphZoom(layerCount: number, viewWidth: number): number {
  if (viewWidth <= 0) {
    return 1
  }
  return clampGraphZoom(Math.min(1, viewWidth / graphContentWidth(layerCount)))
}

/**
 * The graph's zoom, with its wheel (pinch, or Ctrl or ⌘ with the wheel) and the steps a button or
 * key takes. A wheel zoom keeps the point under the pointer where it is.
 */
export function useGraphZoom(
  scroller: React.RefObject<HTMLElement | null>,
  layerCount: number
): {
  zoom: number
  zoomIn: () => void
  zoomOut: () => void
  fit: () => void
  reset: () => void
} {
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(zoom)
  const anchor = useRef<{ x: number; y: number; ratio: number } | null>(null)
  zoomRef.current = zoom

  const apply = useCallback(
    (next: number, at?: { x: number; y: number }) => {
      const clamped = clampGraphZoom(next)
      if (clamped === zoomRef.current) {
        return
      }
      const view = scroller.current?.getBoundingClientRect()
      // Why the middle when no pointer: a button or key zooms around what the person is looking at.
      anchor.current = {
        x: at ? at.x - (view?.left ?? 0) : (view?.width ?? 0) / 2,
        y: at ? at.y - (view?.top ?? 0) : (view?.height ?? 0) / 2,
        ratio: clamped / zoomRef.current
      }
      setZoom(clamped)
    },
    [scroller]
  )

  useLayoutEffect(() => {
    const pending = anchor.current
    const element = scroller.current
    anchor.current = null
    if (pending && element) {
      element.scrollLeft = (element.scrollLeft + pending.x) * pending.ratio - pending.x
      element.scrollTop = (element.scrollTop + pending.y) * pending.ratio - pending.y
    }
  }, [zoom, scroller])

  useEffect(() => {
    const element = scroller.current
    if (!element) {
      return
    }
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) {
        return
      }
      // Why not passive: a pinch would otherwise zoom the whole window.
      event.preventDefault()
      apply(wheelGraphZoom(zoomRef.current, event.deltaY), { x: event.clientX, y: event.clientY })
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [scroller, apply])

  return {
    zoom,
    zoomIn: () => apply(stepGraphZoom(zoomRef.current, 1)),
    zoomOut: () => apply(stepGraphZoom(zoomRef.current, -1)),
    fit: () => {
      apply(fitGraphZoom(layerCount, scroller.current?.clientWidth ?? 0))
      if (scroller.current) {
        scroller.current.scrollLeft = 0
      }
    },
    reset: () => apply(1)
  }
}
