import { FONT_FAMILY, exportToSvg, serializeAsJSON } from '@excalidraw/excalidraw'
import type { NonDeletedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, BinaryFiles, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import {
  FIGURE_UNITS_PER_INCH,
  figureFilePaths,
  figurePage
} from '../../../../research-harness/research-figures-model.mjs'
import { cropPhotosForExport } from './research-figure-crops'
import { figureFileText, parseFigureText, sketchFilePath } from './research-figure-document'
import { embedPaperFonts, registerPaperFonts } from './research-figure-paper-fonts'
import { noteFigurePreview } from './research-figure-cowork-store'
import { renderFigurePreview, writeFigurePreview } from './research-figure-preview'
import { FigureRenderError, drawableElementCount } from './research-figure-preview-check'
import {
  projectAbsolutePath,
  writeProjectBinary,
  writeProjectLargeText,
  type ProjectFileOwner
} from './research-project-files'
import { translate } from '@/i18n/i18n'

export type FigureTarget = { owner: ProjectFileOwner; folder: string; slug: string }
/** What an export reads: the editor's canvas, or a scene restored off-screen (background). */
export type FigureExportSource = {
  getSceneElements: () => readonly NonDeletedExcalidrawElement[]
  getFiles: () => BinaryFiles
  getAppState: () => Partial<Omit<AppState, 'offsetTop' | 'offsetLeft'>>
}
/** Who drew a preview: the open editor, or Aster's background renderer. */
export type FigurePreviewRenderer = 'editor' | 'background'

// Why: frames are editing aids; exports show their contents, never their outline or name.
const EXPORT_FRAME_RENDERING = { enabled: true, clip: true, name: false, outline: false }

/** The scene as Aster stores it: Excalidraw's own JSON, pretty-printed. */
export function figureSceneText(api: ExcalidrawImperativeAPI): string {
  const scene: unknown = JSON.parse(
    serializeAsJSON(
      api.getSceneElementsIncludingDeleted(),
      api.getAppState(),
      api.getFiles(),
      'local'
    )
  )
  if (scene && typeof scene === 'object') {
    Reflect.set(scene, 'source', 'aster')
  }
  return figureFileText(scene)
}

export function exportInput(api: FigureExportSource) {
  const scene = api.getSceneElements()
  const page = figurePage(scene)
  const frame = page
    ? scene.find((element) => element.id === page.id && element.type === 'frame')
    : undefined
  // Why: Excalidraw exports only the exporting frame's own children, so an area's contents
  // count as the page's here; areas are editing aids and never print.
  const elements =
    frame?.type === 'frame'
      ? scene
          .filter((element) => element.type !== 'frame' || element.id === frame.id)
          .map((element) =>
            element.frameId && element.frameId !== frame.id
              ? { ...element, frameId: frame.id }
              : element
          )
      : scene
  return {
    page,
    options: {
      elements,
      files: api.getFiles(),
      appState: {
        ...api.getAppState(),
        exportBackground: true,
        exportWithDarkMode: false,
        viewBackgroundColor: '#ffffff',
        frameRendering: EXPORT_FRAME_RENDERING
      },
      exportPadding: page ? 0 : 16,
      exportingFrame: frame?.type === 'frame' ? frame : null
    }
  }
}

const EDITOR_SETTLE_POLLS = 12
const EDITOR_SETTLE_MS = 500

/**
 * The export's input once the canvas holds what the file does. The open editor hands out its
 * canvas before a big scene has loaded into it, so an export that starts at once would print an
 * empty page (and stamp it as this version's preview); this waits for the drawing to arrive, and
 * throws when it never does instead of writing a blank.
 */
async function settledExportInput(
  api: FigureExportSource,
  sceneText: string,
  patient: boolean
): Promise<ReturnType<typeof exportInput>> {
  const wanted = drawableElementCount(parseFigureText(sceneText).elements)
  for (let poll = 0; ; poll += 1) {
    const input = exportInput(api)
    if (wanted === 0 || drawableElementCount(input.options.elements) > 0) {
      return input
    }
    if (!patient || poll >= EDITOR_SETTLE_POLLS) {
      throw new FigureRenderError(
        'blank',
        `Aster had nothing to draw although the file holds ${wanted} drawn element${wanted === 1 ? '' : 's'} (the scene did not load into the exporter)`,
        true
      )
    }
    await new Promise((resolve) => setTimeout(resolve, EDITOR_SETTLE_MS))
  }
}

/**
 * Writes `<slug>.svg` and the vector `<slug>.pdf` at the page's printed size (or the drawing's,
 * at 144 units per inch, when the figure has no page frame), then the preview. Nothing is written
 * unless the page was drawn: a blank or lost drawing throws before any file changes. `signal`
 * stops the writes of a render that timed out.
 */
export async function writeFigureExports(
  api: FigureExportSource,
  target: FigureTarget,
  sceneText: string,
  renderer: FigurePreviewRenderer = 'editor',
  { signal }: { signal?: AbortSignal } = {}
): Promise<void> {
  const render = window.api.researchFigures?.renderExports
  if (!render) {
    throw new Error(translate('research.figures.export.update', 'Update Aster to export figures.'))
  }
  const { page, options } = await settledExportInput(api, sceneText, renderer === 'editor')
  registerPaperFonts(FONT_FAMILY)
  const svg = await exportToSvg({
    ...options,
    ...(await cropPhotosForExport(options.elements, options.files))
  })
  // Why inline: the PDF is printed from this SVG elsewhere, where only its own fonts exist.
  await embedPaperFonts(svg)
  const width = Number(svg.getAttribute('width')) || 1
  const height = Number(svg.getAttribute('height')) || 1
  signal?.throwIfAborted()
  const exports = await render({
    svg: svg.outerHTML,
    widthIn: page?.widthIn ?? width / FIGURE_UNITS_PER_INCH,
    heightIn: page?.heightIn ?? height / FIGURE_UNITS_PER_INCH
  })
  const pdf = Uint8Array.from(window.atob(exports.pdf), (char) => char.charCodeAt(0))
  // Why before any write: a blank page must leave the old exports and preview as they were.
  const rendered = await renderFigurePreview(pdf, sceneText)
  signal?.throwIfAborted()
  const files = figureFilePaths(target.folder, target.slug)
  await writeProjectLargeText(target.owner, files.svg, exports.svg, { signal })
  await writeProjectBinary(target.owner, files.pdf, pdf, { signal })
  signal?.throwIfAborted()
  const sidecar = await writeFigurePreview(target.owner, target, pdf, sceneText, {
    referencePath: page?.reference ?? null,
    renderer,
    rendered,
    signal
  })
  noteFigurePreview(target, sidecar)
}

/** Saves pasted sketch images as files the agent can open; returns their absolute paths. */
export async function writeFigureSketches(
  api: ExcalidrawImperativeAPI,
  target: FigureTarget,
  elementIds: readonly string[]
): Promise<{ elementId: string; path: string }[]> {
  const files = api.getFiles()
  const sketches: { elementId: string; path: string }[] = []
  for (const element of api.getSceneElements()) {
    if (element.type !== 'image' || !element.fileId || !elementIds.includes(element.id)) {
      continue
    }
    const file = files[element.fileId]
    const match = file ? /^data:([^;,]+);base64,(.*)$/.exec(file.dataURL) : null
    if (!match) {
      continue
    }
    const path = sketchFilePath(target.folder, target.slug, element.id, match[1])
    await writeProjectBinary(
      target.owner,
      path,
      Uint8Array.from(window.atob(match[2]), (char) => char.charCodeAt(0))
    )
    sketches.push({ elementId: element.id, path: projectAbsolutePath(target.owner, path) })
  }
  return sketches
}
