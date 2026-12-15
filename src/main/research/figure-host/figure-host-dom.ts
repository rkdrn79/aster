// The browser pieces Excalidraw's export reaches for, set up inside the render worker only (never
// in orcad's own thread): a happy-dom window that loads nothing from files or the network, a 2D
// canvas that only measures text (from the figure kit's advance tables), and fonts that count as
// loaded. The export writes SVG markup; nothing here draws pixels.
import { Window } from 'happy-dom'
import { canvasTextWidth } from '../../../research-harness/research-figures-raster.mjs'

/** What Excalidraw reads from a 2D context while it exports; drawing calls do nothing. */
function measuringContext(): Record<string | symbol, unknown> {
  const state: Record<string | symbol, unknown> = {
    font: '10px sans-serif',
    filter: 'none',
    measureText: (text: string) => {
      const width = canvasTextWidth(String(state.font), String(text))
      return {
        width,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        actualBoundingBoxAscent: 0,
        actualBoundingBoxDescent: 0
      }
    }
  }
  const noop = (): undefined => undefined
  return new Proxy(state, {
    get: (target, key) => (key in target ? target[key] : noop),
    set: (target, key, value) => {
      target[key] = value
      return true
    }
  })
}

class LoadedFontFace {
  readonly family: string
  status = 'loaded'
  loaded: Promise<LoadedFontFace>

  constructor(family: string) {
    this.family = family
    this.loaded = Promise.resolve(this)
  }

  load(): Promise<LoadedFontFace> {
    return this.loaded
  }
}

const GLOBALS = [
  'window',
  'document',
  'navigator',
  'location',
  'DOMParser',
  'XMLSerializer',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'HTMLCanvasElement',
  'HTMLImageElement',
  'Image',
  'Event',
  'CustomEvent',
  'EventTarget',
  'MutationObserver',
  'ResizeObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'devicePixelRatio',
  'matchMedia',
  'innerWidth',
  'innerHeight',
  'screen',
  'localStorage'
] as const

/**
 * Makes this thread look enough like a browser for Excalidraw's `restore` and `exportToSvg`.
 * Call once per worker, before Excalidraw is imported (it probes the canvas at load).
 */
export function installFigureDom(): void {
  const blocked = (): Promise<never> =>
    Promise.reject(new Error('The figure renderer loads nothing from the network.'))
  const window = new Window({
    url: 'https://figure-host.invalid/',
    settings: {
      disableJavaScriptFileLoading: true,
      disableJavaScriptEvaluation: true,
      disableCSSFileLoading: true,
      disableIframePageLoading: true,
      disableComputedStyleRendering: true,
      handleDisabledFileLoadingAsSuccess: true,
      navigation: {
        disableMainFrameNavigation: true,
        disableChildFrameNavigation: true,
        disableChildPageNavigation: true
      },
      fetch: { interceptor: { beforeAsyncRequest: blocked } }
    }
  })
  // Why the prototype: every canvas Excalidraw makes, at load and while it exports, measures.
  Reflect.set(window.HTMLCanvasElement.prototype, 'getContext', measuringContext)
  for (const name of GLOBALS) {
    Reflect.defineProperty(globalThis, name, {
      value: Reflect.get(window, name),
      configurable: true,
      writable: true
    })
  }
  const fonts = {
    add: () => fonts,
    delete: () => true,
    has: () => true,
    check: () => true,
    load: () => Promise.resolve([]),
    forEach: () => undefined,
    ready: Promise.resolve(),
    status: 'loaded'
  }
  Reflect.defineProperty(window.document, 'fonts', { value: fonts, configurable: true })
  // Why both scopes: Excalidraw reads some names off `window` and some as globals.
  for (const scope of [globalThis, window]) {
    Reflect.set(scope, 'FontFace', LoadedFontFace)
    // Why: the export never fetches with fonts left out, and anything that tries fails here.
    Reflect.set(scope, 'fetch', blocked)
  }
  Reflect.set(window, 'EXCALIDRAW_ASSET_PATH', 'https://figure-host.invalid/')
}
