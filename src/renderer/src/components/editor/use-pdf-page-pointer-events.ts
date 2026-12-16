import { useEffect, useRef, type RefObject } from 'react'
import type { PDFViewer as PdfJsViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import { pdfPagePointAt, type PdfPagePoint } from './pdf-page-point'

/**
 * Reports where on a page a double-click or right-click landed, in PDF points from its top-left
 * (a SyncTeX source jump, a "Show in TeX source" menu item). The latest callbacks are used without
 * re-attaching the listeners.
 */
export function usePdfPagePointerEvents(
  containerRef: RefObject<HTMLElement | null>,
  viewerRef: RefObject<InstanceType<typeof PdfJsViewer> | null>,
  handlers: {
    onPageDoubleClick?: (point: PdfPagePoint) => void
    onPageContextMenu?: (point: PdfPagePoint | null) => void
  }
): void {
  const latest = useRef(handlers)
  latest.current = handlers
  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }
    const pointOf = (event: MouseEvent): PdfPagePoint | null => {
      const viewer = viewerRef.current
      return viewer && event.target instanceof Element
        ? pdfPagePointAt(viewer, event.target, event.clientX, event.clientY)
        : null
    }
    const onDoubleClick = (event: MouseEvent): void => {
      const handler = latest.current.onPageDoubleClick
      const point = handler ? pointOf(event) : null
      if (handler && point) {
        handler(point)
      }
    }
    const onContextMenu = (event: MouseEvent): void =>
      latest.current.onPageContextMenu?.(pointOf(event))
    container.addEventListener('dblclick', onDoubleClick)
    // Why capture: the menu's own trigger reads the event after this has recorded the spot.
    container.addEventListener('contextmenu', onContextMenu, true)
    return () => {
      container.removeEventListener('dblclick', onDoubleClick)
      container.removeEventListener('contextmenu', onContextMenu, true)
    }
  }, [containerRef, viewerRef])
}
