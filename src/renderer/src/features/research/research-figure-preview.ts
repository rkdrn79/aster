import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { buildPdfJsDocumentOptions } from '@/components/editor/pdf-js-document-options'
import { lintFigureScene } from '../../../../research-harness/research-figures-lint.mjs'
import {
  figureFilePaths,
  figurePreviewPaths,
  type FigureElement
} from '../../../../research-harness/research-figures-model.mjs'
import { canvasPng, writeFigureCompare } from './research-figure-compare'
import { drawLintMarks, lintMarks } from './research-figure-lint-marks'
import { parseFigureText, sceneSha256 } from './research-figure-document'
import {
  FigureRenderError,
  canvasIsBlank,
  previewProblem,
  previewSidecarSound,
  type FigureRenderFailure
} from './research-figure-preview-check'
import {
  listProjectDirectory,
  projectRecordRoot,
  writeProjectBinary,
  writeProjectText,
  type ProjectFileOwner
} from './research-project-files'

// Why 216: a double-column figure (6.75 in) comes out about 1460 px wide, enough to read 7 pt text.
export const FIGURE_PREVIEW_DPI = 216
// Why 150: the figure at about the size it has on paper, where small labels stop being legible.
export const FIGURE_PRINT_DPI = 150
/** The preview's pixels per scene unit (a unit is 1/144 in). */
export const FIGURE_PREVIEW_PX_PER_UNIT = FIGURE_PREVIEW_DPI / 144

// Why here too: the PDF viewer sets the same worker, but the preview may render before it loads.
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type FigurePreviewSidecar = {
  scene: string
  sceneSha256: string
  widthPx: number
  heightPx: number
  renderedAt: string
  /** Reference beside preview, and preview over reference, when the figure recreates one. */
  compare?: string
  overlay?: string
  /** The same page at FIGURE_PRINT_DPI, and the preview with the lint findings boxed. */
  print?: string
  printDpi?: number
  lint?: string
  lintFindings?: number
  /**
   * The open editor, Aster's background renderer, or the project's host while Aster was away (a
   * draft: Aster draws it again when it is back); absent in previews from before 1.2.3.
   */
  renderer?: 'editor' | 'background' | 'host'
  /** Set by the host: the PDF beside the scene is this preview as one picture, not vector. */
  pdf?: 'raster-draft'
  /** Why the latest version of the scene could not be drawn; the fields above then show an older one. */
  failure?: FigureRenderFailure
}

async function renderPage(page: pdfjs.PDFPageProxy, dpi: number) {
  const viewport = page.getViewport({ scale: dpi / 72 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  // Why the print intent: the default one schedules every step on requestAnimationFrame, which a
  // minimized or covered window never runs, so a background render would wait forever. The print
  // intent draws the same pixels without it (a figure PDF has no annotations to leave out).
  await page.render({ canvas, viewport, background: '#ffffff', intent: 'print' }).promise
  return canvas
}

/** Page 1 of the exported PDF as a PNG (exactly what the paper will show), and at print size. */
export async function renderPdfPreview(pdf: Uint8Array): Promise<{
  png: Uint8Array
  canvas: HTMLCanvasElement
  widthPx: number
  heightPx: number
  print: Uint8Array
}> {
  const task = pdfjs.getDocument(buildPdfJsDocumentOptions(pdf.slice(), document.baseURI))
  try {
    const page = await (await task.promise).getPage(1)
    const canvas = await renderPage(page, FIGURE_PREVIEW_DPI)
    return {
      png: await canvasPng(canvas),
      canvas,
      widthPx: canvas.width,
      heightPx: canvas.height,
      print: await canvasPng(await renderPage(page, FIGURE_PRINT_DPI))
    }
  } finally {
    void task.destroy().catch(() => undefined)
  }
}

/** The preview with each lint finding boxed and named, or null when the lint finds nothing. */
async function lintPng(sceneText: string, canvas: HTMLCanvasElement) {
  const scene = parseFigureText(sceneText)
  if (scene.issues.length) {
    return null
  }
  const findings = lintFigureScene(JSON.parse(sceneText))
  const count = findings.errors.length + findings.warnings.length
  if (!count) {
    return null
  }
  const marks = lintMarks(scene.elements, findings, FIGURE_PREVIEW_DPI)
  return { png: await canvasPng(drawLintMarks(canvas, marks, FIGURE_PREVIEW_DPI)), count }
}

export type RenderedFigurePreview = Awaited<ReturnType<typeof renderPdfPreview>>

/**
 * Draws the exported PDF as the preview and checks it: a blank page, or one far smaller than the
 * figure's page, throws instead of standing in for the scene (an agent would judge from it).
 */
export async function renderFigurePreview(
  pdf: Uint8Array,
  sceneText: string
): Promise<RenderedFigurePreview> {
  const preview = await renderPdfPreview(pdf)
  const problem = previewProblem({
    elements: parseFigureText(sceneText).elements,
    size: { width: preview.widthPx, height: preview.heightPx },
    blank: () => canvasIsBlank(preview.canvas),
    pxPerUnit: FIGURE_PREVIEW_PX_PER_UNIT
  })
  if (problem) {
    throw new FigureRenderError('blank', `Aster drew nothing usable: ${problem}`, false)
  }
  return preview
}

/** The agent's eyes: the PNG and a sidecar naming the scene version it shows, never committed. */
export async function writeFigurePreview(
  owner: ProjectFileOwner,
  target: { folder: string; slug: string },
  pdf: Uint8Array,
  sceneText: string,
  {
    referencePath = null,
    renderer = 'editor',
    rendered,
    signal
  }: {
    referencePath?: string | null
    renderer?: 'editor' | 'background'
    /** The preview `renderFigurePreview` already drew from this PDF. */
    rendered?: RenderedFigurePreview
    /** Stops the writes of a render that timed out. */
    signal?: AbortSignal
  } = {}
): Promise<FigurePreviewSidecar> {
  const paths = figurePreviewPaths(await projectRecordRoot(owner), target.slug)
  const preview = rendered ?? (await renderFigurePreview(pdf, sceneText))
  await writeProjectBinary(owner, paths.png, preview.png, { signal })
  await writeProjectBinary(owner, paths.print, preview.print, { signal })
  const linted = await lintPng(sceneText, preview.canvas)
  if (linted) {
    await writeProjectBinary(owner, paths.lint, linted.png, { signal })
  }
  await ensureCacheIgnored(owner, paths.directory)
  // Why before the sidecar: the agent waits on the sidecar, so the comparison is ready with it.
  const compared = referencePath
    ? await writeFigureCompare(owner, paths, referencePath, preview.canvas)
    : null
  const sidecar: FigurePreviewSidecar = {
    scene: figureFilePaths(target.folder, target.slug).scene,
    sceneSha256: await sceneSha256(sceneText),
    widthPx: preview.widthPx,
    heightPx: preview.heightPx,
    renderedAt: new Date().toISOString(),
    ...compared,
    print: paths.print,
    printDpi: FIGURE_PRINT_DPI,
    ...(linted ? { lint: paths.lint, lintFindings: linted.count } : {}),
    renderer
  }
  signal?.throwIfAborted()
  await writeProjectText(owner, paths.sidecar, `${JSON.stringify(sidecar, null, 2)}\n`)
  return sidecar
}

async function ensureCacheIgnored(owner: ProjectFileOwner, directory: string): Promise<void> {
  const entries = await listProjectDirectory(owner, directory)
  if (!entries?.some((entry) => entry.name === '.gitignore')) {
    await writeProjectText(owner, `${directory}/.gitignore`, '*\n')
  }
}

/** The preview sidecar as written, or null when there is none or it does not read. */
export async function readFigurePreviewSidecar(
  owner: ProjectFileOwner,
  slug: string,
  read: (owner: ProjectFileOwner, path: string) => Promise<string>
): Promise<Partial<FigurePreviewSidecar> | null> {
  try {
    const paths = figurePreviewPaths(await projectRecordRoot(owner), slug)
    const value: unknown = JSON.parse(await read(owner, paths.sidecar))
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

/**
 * Says in the sidecar why this version of the scene could not be drawn, keeping what is there of
 * the last good preview, so `figures preview` tells the agent at once instead of waiting it out.
 */
export async function writeFigureRenderFailure(
  owner: ProjectFileOwner,
  target: { folder: string; slug: string },
  failure: Omit<FigureRenderFailure, 'at'>,
  read: (owner: ProjectFileOwner, path: string) => Promise<string>
): Promise<void> {
  const paths = figurePreviewPaths(await projectRecordRoot(owner), target.slug)
  const previous = await readFigurePreviewSidecar(owner, target.slug, read)
  await ensureCacheIgnored(owner, paths.directory)
  const next = {
    scene: figureFilePaths(target.folder, target.slug).scene,
    ...previous,
    failure: { ...failure, at: new Date().toISOString() }
  }
  await writeProjectText(owner, paths.sidecar, `${JSON.stringify(next, null, 2)}\n`)
}

/**
 * The scene hash the current preview was rendered from, or null when there is none. With `scene`
 * (the figure's elements) a preview that cannot stand for it (a recorded failure, or one far
 * smaller than the page: an older Aster stamped blank ones with the right hash) counts as none.
 */
export async function readFigurePreviewHash(
  owner: ProjectFileOwner,
  slug: string,
  read: (owner: ProjectFileOwner, path: string) => Promise<string>,
  scene?: { elements: readonly FigureElement[] }
): Promise<string | null> {
  const value = await readFigurePreviewSidecar(owner, slug, read)
  const hash: unknown = value?.sceneSha256
  if (typeof hash !== 'string') {
    return null
  }
  return scene && !previewSidecarSound(value, scene.elements, FIGURE_PREVIEW_PX_PER_UNIT)
    ? null
    : hash
}
