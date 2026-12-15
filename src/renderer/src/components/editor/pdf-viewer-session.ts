import type * as pdfjsLib from 'pdfjs-dist'
import {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer as PdfJsViewer
} from 'pdfjs-dist/web/pdf_viewer.mjs'
import {
  applyPdfScalePreference,
  zoomPdfViewerWithWheel,
  type PdfScalePreference
} from './pdf-scale-preference'
import { pdfViewPositionCache, setWithLRU } from '@/lib/scroll-cache'
import {
  buildPdfScrollDestination,
  clampPdfViewPosition,
  createPdfViewPositionRecorder
} from './pdf-view-position'

const USER_SCROLL_INPUT_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
// Why: dragging a pane divider resizes every frame; refit once the width settles.
const REFIT_DEBOUNCE_MS = 120

function watchUserScrollInput(container: HTMLElement, onInput: () => void): () => void {
  for (const type of USER_SCROLL_INPUT_EVENTS) {
    container.addEventListener(type, onInput, { passive: true })
  }
  return () => {
    for (const type of USER_SCROLL_INPUT_EVENTS) {
      container.removeEventListener(type, onInput)
    }
  }
}

export function createPdfViewerSession({
  container,
  viewerDiv,
  doc,
  scrollCacheKey,
  scalePreference,
  getScalePreference,
  scaleBounds,
  onScaleChanging,
  onWheelZoom
}: {
  container: HTMLDivElement
  viewerDiv: HTMLDivElement
  doc: pdfjsLib.PDFDocumentProxy
  scrollCacheKey: string | null
  scalePreference: PdfScalePreference
  getScalePreference: () => PdfScalePreference
  scaleBounds: { min: number; max: number }
  onScaleChanging: (scale: number) => void
  onWheelZoom: (scale: number) => void
}): {
  viewer: InstanceType<typeof PdfJsViewer>
  eventBus: InstanceType<typeof EventBus>
  findController: InstanceType<typeof PDFFindController>
  dispose: () => void
} {
  let cancelled = false
  const eventBus = new EventBus()

  const linkService = new PDFLinkService({ eventBus })

  const findController = new PDFFindController({ linkService, eventBus })

  const abortController = new AbortController()
  const viewerOptions = {
    container,
    viewer: viewerDiv,
    eventBus,
    linkService,
    findController,
    textLayerMode: 1,
    removePageBorders: true,
    abortSignal: abortController.signal
  }
  const viewer = new PdfJsViewer(viewerOptions)

  linkService.setViewer(viewer)

  const handleScaleChanging = (evt: { scale: number }): void => {
    // Why: a zero or NaN scale is never a zoom the reader chose; it would read "0%".
    if (!cancelled && evt.scale > 0) {
      onScaleChanging(evt.scale)
    }
  }
  eventBus.on('scalechanging', handleScaleChanging)

  // Why: Chromium reports trackpad pinch as ctrl-wheel; unclaimed, it only scrolls the PDF.
  container.addEventListener(
    'wheel',
    (event) => {
      const scale = zoomPdfViewerWithWheel(viewer, event, scaleBounds)
      if (scale !== null) {
        onWheelZoom(scale)
      }
    },
    { passive: false, signal: abortController.signal }
  )

  // Why: each displayed document owns its scroll recorder and cache key.
  const recorder = scrollCacheKey
    ? createPdfViewPositionRecorder({
        key: scrollCacheKey,
        write: (key, position) => setWithLRU(pdfViewPositionCache, key, position)
      })
    : null

  const handleUpdateViewArea = (evt: { location?: unknown }): void => {
    recorder?.record(evt?.location)
  }

  let restored: ReturnType<typeof buildPdfScrollDestination> | null = null
  let userMoved = false
  let detachInputWatcher: (() => void) | null = null
  const markUserMoved = (): void => {
    userMoved = true
    detachInputWatcher?.()
    recorder?.arm()
  }

  const handlePagesInit = (): void => {
    // pdf.js initializes the first page at its default scale after setDocument.
    // Apply the saved fit mode once page dimensions and the container width exist.
    applyPdfScalePreference(viewer, scalePreference, scaleBounds)
    const cached = scrollCacheKey ? pdfViewPositionCache.get(scrollCacheKey) : undefined
    const clamped = cached ? clampPdfViewPosition(cached, viewer.pagesCount) : null
    if (!clamped) {
      recorder?.arm()
      return
    }
    restored = buildPdfScrollDestination(clamped)
    viewer.scrollPageIntoView(restored)
    // Why: provisional restore events must not overwrite the cached position.
    const detach = watchUserScrollInput(container, markUserMoved)
    detachInputWatcher = (): void => {
      detachInputWatcher = null
      detach()
    }
  }

  let pendingVisiblePagesLoaded = false
  let wasMeasurable = container.clientWidth > 0 && container.clientHeight > 0
  let lastMeasuredWidth = container.clientWidth
  let visibilityTimer: ReturnType<typeof setTimeout> | null = null
  // Why: pagesloaded can finish while visible, then a tab can hide and reveal the same viewer.
  const visibilityObserver = new ResizeObserver(() => {
    const measurable = container.clientWidth > 0 && container.clientHeight > 0
    const widthChanged = container.clientWidth !== lastMeasuredWidth
    if (measurable && (!wasMeasurable || widthChanged)) {
      if (visibilityTimer !== null) {
        clearTimeout(visibilityTimer)
      }
      visibilityTimer = setTimeout(
        () => {
          visibilityTimer = null
          if (cancelled || container.clientWidth === 0 || container.clientHeight === 0) {
            return
          }
          // Why: a viewer that loaded while hidden fitted to a 0-wide pane; fit again now that
          // the pane has a width, before the scroll position is restored against page heights.
          if (getScalePreference() === 'page-width') {
            applyPdfScalePreference(viewer, 'page-width', scaleBounds)
          }
          if (pendingVisiblePagesLoaded) {
            handlePagesLoaded()
          } else {
            viewer.update()
          }
        },
        wasMeasurable ? REFIT_DEBOUNCE_MS : 0
      )
    }
    wasMeasurable = measurable
    lastMeasuredWidth = container.clientWidth
  })
  visibilityObserver.observe(container)

  // Why: restore again with real page heights unless the reader already moved.
  const handlePagesLoaded = (): void => {
    // Why: a hidden viewer cannot restore; keep its recorder disarmed until visible.
    if (container.clientWidth === 0 || container.clientHeight === 0) {
      pendingVisiblePagesLoaded = true
      return
    }
    pendingVisiblePagesLoaded = false
    const destination = restored
    restored = null
    detachInputWatcher?.()
    if (cancelled) {
      return
    }
    if (destination && !userMoved) {
      viewer.scrollPageIntoView(destination)
    }
    // A viewer mounted before its pane has a measurable height can have pages
    // without a painted canvas until the first scroll. Schedule the visible
    // pages now, including the initial position with no cached destination.
    viewer.update()
    recorder?.arm()
  }

  eventBus.on('pagesinit', handlePagesInit)
  eventBus.on('pagesloaded', handlePagesLoaded)
  eventBus.on('updateviewarea', handleUpdateViewArea)
  // Why: finding a match moves the reader without input on the scroll container.
  eventBus.on('find', markUserMoved)

  const dispose = (): void => {
    if (cancelled) {
      return
    }
    cancelled = true
    // Why: teardown events must not overwrite the reader's final position.
    detachInputWatcher?.()
    visibilityObserver.disconnect()
    if (visibilityTimer !== null) {
      clearTimeout(visibilityTimer)
      visibilityTimer = null
    }
    recorder?.dispose()
    eventBus.off('pagesinit', handlePagesInit)
    eventBus.off('pagesloaded', handlePagesLoaded)
    eventBus.off('updateviewarea', handleUpdateViewArea)
    eventBus.off('find', markUserMoved)
    eventBus.off('scalechanging', handleScaleChanging)
    // Why: detach cancels renders and clears the find controller before worker destruction.
    try {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: pdf.js accepts null to detach a document, but its declaration omits null.
      viewer.setDocument(null as unknown as pdfjsLib.PDFDocumentProxy)
    } finally {
      // Why: setDocument(null) does not release pdf.js's scroll listener and ResizeObserver.
      abortController.abort()
      // Why: the default localization service owns a separate MutationObserver.
      void viewer.l10n?.destroy().catch(() => {})
    }
  }
  try {
    viewer.setDocument(doc)
    linkService.setDocument(doc)
    findController.setDocument(doc)
    applyPdfScalePreference(viewer, scalePreference, scaleBounds)
  } catch (error) {
    dispose()
    throw error
  }
  return { viewer, eventBus, findController, dispose }
}
