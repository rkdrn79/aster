// A figure scene to the SVG Excalidraw exports for it, the way the desktop's editor and background
// renderer do (research-figures-export.ts `exportInput`, research-figure-background-render.ts):
// the file repaired and restored by Excalidraw itself, the page frame as the exporting frame with
// areas' contents counted as the page's, no frame outline or name, a white background, and the
// paper look's serif faces known to Excalidraw's family table. Runs in the render worker.
import {
  FIGURE_UNITS_PER_INCH,
  checkFigureScene,
  figurePage,
  repairFigureScene,
  type FigureElement
} from '../../../research-harness/research-figures-model.mjs'
import { PAPER_SERIF } from '../../../research-harness/research-figures-paper-fonts.mjs'
import { drawableCount } from '../../../research-harness/research-figures-raster.mjs'
import { FigureHostError } from './figure-host-errors'

/** The parts of `@excalidraw/excalidraw` the export uses, looked up once the DOM is in place. */
export type ExcalidrawExportApi = {
  restore: (data: unknown) => { elements: unknown[]; files: unknown; appState: unknown }
  nonDeleted: (elements: unknown[]) => unknown[]
  exportToSvg: (options: Record<string, unknown>) => Promise<{ outerHTML: string }>
  /** Adds a family to Excalidraw's own `FONT_FAMILY` table unless it is there already. */
  addFontFamily: (name: string, id: number) => void
}

export type FigureSvg = {
  svg: string
  /** The printed size: the page frame's, or the drawing's at 144 units per inch without one. */
  widthIn: number
  heightIn: number
  /** The file's own elements (repaired), which the lint and the blank check read. */
  elements: FigureElement[]
}

// Why: frames are editing aids; exports show their contents, never their outline or name.
const EXPORT_FRAME_RENDERING = { enabled: true, clip: true, name: false, outline: false }

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** The figure's elements as the model reads them (id and type at least). */
export function sceneElements(value: unknown): FigureElement[] {
  const elements = isRecord(value) ? value.elements : null
  return Array.isArray(elements)
    ? elements.filter(
        (element): element is FigureElement =>
          isRecord(element) && typeof element.id === 'string' && typeof element.type === 'string'
      )
    : []
}

/** The page frame as the exporting frame; an area's children count as the page's (areas never print). */
function exportElements(elements: unknown[]): { elements: unknown[]; frame: unknown } {
  const page = figurePage(sceneElements({ elements }))
  const frame = page
    ? elements.find(
        (element) => isRecord(element) && element.id === page.id && element.type === 'frame'
      )
    : undefined
  if (!isRecord(frame)) {
    return { elements, frame: null }
  }
  return {
    frame,
    elements: elements
      .filter(
        (element) => !isRecord(element) || element.type !== 'frame' || element.id === frame.id
      )
      .map((element) =>
        isRecord(element) && typeof element.frameId === 'string' && element.frameId !== frame.id
          ? { ...element, frameId: frame.id }
          : element
      )
  }
}

/** The scene file's text to Excalidraw's SVG of it; throws a FigureHostError a person can read. */
export async function figureSceneSvg(
  api: ExcalidrawExportApi,
  sceneText: string
): Promise<FigureSvg> {
  let parsed: unknown
  try {
    parsed = JSON.parse(sceneText)
  } catch (error) {
    throw new FigureHostError(
      'invalid',
      `the file does not open: Not valid JSON yet: ${error instanceof Error ? error.message : String(error)}`,
      false
    )
  }
  // Why repair first: one element with a NaN coordinate must not keep the whole figure closed.
  const scene = repairFigureScene(parsed).scene
  const issues = checkFigureScene(scene)
  if (issues.length) {
    throw new FigureHostError('invalid', `the file does not open: ${issues[0]}`, false)
  }
  const files = isRecord(scene) && isRecord(scene.files) ? scene.files : {}
  const appState = isRecord(scene) && isRecord(scene.appState) ? scene.appState : {}
  const restored = api.restore({ elements: sceneElements(scene), files, appState })
  const live = api.nonDeleted(restored.elements)
  const { elements, frame } = exportElements(live)
  const wanted = drawableCount(sceneElements(scene))
  if (wanted > 0 && drawableCount(sceneElements({ elements })) === 0) {
    throw new FigureHostError(
      'blank',
      `Aster had nothing to draw although the file holds ${wanted} drawn element${wanted === 1 ? '' : 's'} (the scene did not load into the exporter)`,
      false
    )
  }
  // Why: the paper look's faces live under family numbers Excalidraw leaves unused.
  for (const face of Object.values(PAPER_SERIF)) {
    api.addFontFamily(face.name, face.id)
  }
  const svg = await api.exportToSvg({
    elements,
    files: restored.files,
    appState: {
      ...(isRecord(restored.appState) ? restored.appState : {}),
      exportBackground: true,
      exportWithDarkMode: false,
      viewBackgroundColor: '#ffffff',
      frameRendering: EXPORT_FRAME_RENDERING
    },
    exportPadding: frame ? 0 : 16,
    exportingFrame: frame,
    // Why: the rasteriser is handed the font files themselves; @font-face rules are ignored there.
    skipInliningFonts: true
  })
  const markup = svg.outerHTML
  const page = figurePage(sceneElements({ elements: live }))
  const size = /<svg\b[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/.exec(markup)
  const width = Number(size?.[1]) || 1
  const height = Number(size?.[2]) || 1
  return {
    svg: markup,
    widthIn: page?.widthIn ?? width / FIGURE_UNITS_PER_INCH,
    heightIn: page?.heightIn ?? height / FIGURE_UNITS_PER_INCH,
    elements: sceneElements(scene)
  }
}
