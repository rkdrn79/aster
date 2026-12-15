// The figure renderer's worker thread: Excalidraw's export under happy-dom and resvg live only
// here, so a huge or hostile scene is held by this thread's memory limit and time limit, never by
// orcad's own event loop. One render at a time; the parent ends the thread when it runs too long.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { installFigureDom } from './figure-host-dom'
import { describeFigureHostError } from './figure-host-errors'
import type { ExcalidrawExportApi } from './figure-host-export'
import { createFigureRasterizer, type FigureRasterizer } from './figure-host-raster'
import { renderFigureOnHost } from './figure-host-render'
import {
  isFigureHostWorkerRequest,
  type FigureHostWorkerData,
  type FigureHostWorkerReply
} from './figure-host-worker-protocol'

const FONT_FILE = /\.(woff2|ttf|otf)$/i

function method(module: unknown, name: string): (...args: unknown[]) => unknown {
  const value: unknown = module && typeof module === 'object' ? Reflect.get(module, name) : null
  if (typeof value !== 'function') {
    throw new Error(`This build's Excalidraw has no ${name}.`)
  }
  return (...args) => Reflect.apply(value, module, args)
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {}
}

/** Excalidraw's export functions, imported only once the DOM stand-in is in place. */
async function loadExcalidraw(): Promise<ExcalidrawExportApi> {
  installFigureDom()
  const module: unknown = await import('@excalidraw/excalidraw')
  const restore = method(module, 'restore')
  const nonDeleted = method(module, 'getNonDeletedElements')
  const exportToSvg = method(module, 'exportToSvg')
  const fontFamilies: unknown =
    module && typeof module === 'object' ? Reflect.get(module, 'FONT_FAMILY') : null
  if (!fontFamilies || typeof fontFamilies !== 'object') {
    throw new Error("This build's Excalidraw has no FONT_FAMILY table.")
  }
  return {
    restore: (data) => {
      const restored = recordOf(restore(data, null, null, { repairBindings: true }))
      return {
        elements: Array.isArray(restored.elements) ? restored.elements : [],
        files: restored.files,
        appState: restored.appState
      }
    },
    nonDeleted: (elements) => {
      const live = nonDeleted(elements)
      return Array.isArray(live) ? live : []
    },
    exportToSvg: async (options) => {
      const svg: unknown = await exportToSvg(options)
      const outerHTML: unknown =
        svg && typeof svg === 'object' ? Reflect.get(svg, 'outerHTML') : null
      if (typeof outerHTML !== 'string') {
        throw new Error('Excalidraw exported no SVG.')
      }
      return { outerHTML }
    },
    // Why the live table: the paper faces must be registered where Excalidraw looks them up.
    addFontFamily: (name, id) => {
      if (Reflect.get(fontFamilies, name) === undefined) {
        Reflect.set(fontFamilies, name, id)
      }
    }
  }
}

async function loadRasterizer(data: FigureHostWorkerData): Promise<FigureRasterizer> {
  const names = (await readdir(data.fontsDir)).filter((name) => FONT_FILE.test(name)).sort()
  const fonts = await Promise.all(
    names.map(async (name) => ({
      name,
      data: new Uint8Array(await readFile(join(data.fontsDir, name)))
    }))
  )
  return createFigureRasterizer(new Uint8Array(await readFile(data.wasmPath)), fonts)
}

async function main(): Promise<void> {
  const port = parentPort
  if (!port) {
    return
  }
  const data: FigureHostWorkerData = workerData
  const ready = Promise.all([loadExcalidraw(), loadRasterizer(data)])
  port.on('message', (message: unknown) => {
    if (!isFigureHostWorkerRequest(message)) {
      return
    }
    void ready
      .then(([excalidraw, raster]) => renderFigureOnHost({ excalidraw, raster }, message.sceneText))
      .then(
        (result): FigureHostWorkerReply => ({ id: message.id, ok: true, result }),
        (error: unknown): FigureHostWorkerReply => ({
          id: message.id,
          ok: false,
          error: describeFigureHostError(error)
        })
      )
      .then((reply) => port.postMessage(reply))
  })
}

void main()
