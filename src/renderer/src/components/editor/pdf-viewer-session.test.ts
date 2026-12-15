import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as pdfjsLib from 'pdfjs-dist'
import { createPdfViewerSession } from './pdf-viewer-session'
import { PDF_FALLBACK_SCALE } from './pdf-scale-preference'

type Listener = (event: { scale: number }) => void
type FakeContainer = {
  clientWidth: number
  clientHeight: number
  scrollLeft: number
  scrollTop: number
  addEventListener: () => void
  removeEventListener: () => void
  getBoundingClientRect: () => { left: number; top: number }
}

const PAGE_WIDTH = 816
const BOUNDS = { min: 0.25, max: 5 }
const observers = vi.hoisted((): { fire: () => void }[] => [])

vi.mock('pdfjs-dist/web/pdf_viewer.mjs', () => {
  class EventBus {
    listeners = new Map<string, Set<Listener>>()
    on(name: string, callback: Listener): void {
      const listeners = this.listeners.get(name) ?? new Set()
      listeners.add(callback)
      this.listeners.set(name, listeners)
    }
    off(name: string, callback: Listener): void {
      this.listeners.get(name)?.delete(callback)
    }
    dispatch(name: string, event: { scale: number } = { scale: 0 }): void {
      for (const callback of this.listeners.get(name) ?? []) {
        callback(event)
      }
    }
  }
  class PDFLinkService {
    setViewer(): void {}
    setDocument(): void {}
  }
  class PDFFindController {
    setDocument(): void {}
  }
  // Mirrors pdf.js: "page-width" divides the container's width by the page width, unclamped.
  class PDFViewer {
    pagesCount = 3
    currentScale = 1
    container: FakeContainer
    eventBus: EventBus
    pdfDocument: unknown = null
    l10n = { destroy: () => Promise.resolve() }
    constructor(options: { container: FakeContainer; eventBus: EventBus }) {
      this.container = options.container
      this.eventBus = options.eventBus
    }
    set currentScaleValue(value: string) {
      if (value === 'page-width') {
        this.#set(this.container.clientWidth / PAGE_WIDTH)
      }
    }
    #set(scale: number): void {
      this.currentScale = scale
      this.eventBus.dispatch('scalechanging', { scale })
    }
    setDocument(doc: unknown): void {
      this.pdfDocument = doc
    }
    scrollPageIntoView(): void {}
    update(): void {}
  }
  return { EventBus, PDFLinkService, PDFFindController, PDFViewer }
})

function makeContainer(width: number): FakeContainer {
  return {
    clientWidth: width,
    clientHeight: width === 0 ? 0 : 700,
    scrollLeft: 0,
    scrollTop: 0,
    addEventListener: () => {},
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0 })
  }
}

function resize(container: FakeContainer, width: number): void {
  container.clientWidth = width
  container.clientHeight = width === 0 ? 0 : 700
  for (const observer of observers) {
    observer.fire()
  }
}

function openSession(container: FakeContainer) {
  const scales: number[] = []
  const session = createPdfViewerSession({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a stand-in for the DOM nodes the mocked viewer reads.
    container: container as unknown as HTMLDivElement,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked viewer never touches the viewer div.
    viewerDiv: {} as HTMLDivElement,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked viewer only stores the document.
    doc: {} as pdfjsLib.PDFDocumentProxy,
    scrollCacheKey: null,
    scalePreference: 'page-width',
    getScalePreference: () => 'page-width',
    scaleBounds: BOUNDS,
    onScaleChanging: (scale) => scales.push(scale),
    onWheelZoom: () => {}
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked bus exposes dispatch.
  const bus = session.eventBus as unknown as { dispatch: (name: string) => void }
  return { session, bus, scales }
}

beforeEach(() => {
  vi.useFakeTimers()
  observers.length = 0
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {
        observers.push({ fire: () => this.callback() })
      }
      observe(): void {}
      disconnect(): void {}
    }
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('PDF fit-to-width in a pane that is hidden when the document loads', () => {
  it('shows a sane fallback zoom, never 0%, while the pane has no width', () => {
    const container = makeContainer(0)
    const { session, bus, scales } = openSession(container)

    bus.dispatch('pagesinit')
    bus.dispatch('pagesloaded')

    expect(session.viewer.currentScale).toBe(PDF_FALLBACK_SCALE)
    expect(scales.every((scale) => scale > 0)).toBe(true)
  })

  it('fits the page to the pane once it becomes visible', () => {
    const container = makeContainer(0)
    const { session, bus, scales } = openSession(container)
    bus.dispatch('pagesinit')
    bus.dispatch('pagesloaded')

    resize(container, 617)
    vi.runAllTimers()

    expect(session.viewer.currentScale).toBeCloseTo(617 / PAGE_WIDTH)
    expect(scales.at(-1)).toBeCloseTo(617 / PAGE_WIDTH)
  })

  it('fits again when the visible pane is resized, and ignores a hide in between', () => {
    const container = makeContainer(0)
    const { session, bus } = openSession(container)
    bus.dispatch('pagesinit')
    bus.dispatch('pagesloaded')
    resize(container, 617)
    vi.runAllTimers()

    resize(container, 0)
    vi.runAllTimers()
    expect(session.viewer.currentScale).toBeCloseTo(617 / PAGE_WIDTH)

    resize(container, 760)
    vi.runAllTimers()
    expect(session.viewer.currentScale).toBeCloseTo(760 / PAGE_WIDTH)
  })

  it('fits straight away in a pane that is already visible', () => {
    const container = makeContainer(617)
    const { session, bus } = openSession(container)

    bus.dispatch('pagesinit')
    bus.dispatch('pagesloaded')

    expect(session.viewer.currentScale).toBeCloseTo(617 / PAGE_WIDTH)
  })
})
