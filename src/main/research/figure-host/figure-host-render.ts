// One figure scene to everything the server writes for it: the preview PNG at the desktop's
// preview DPI, the same page at print DPI, the preview with lint findings boxed (when there are
// any), and a one-page raster PDF draft. The same blank and size checks the desktop runs before it
// writes anything: a preview that cannot stand for the scene throws instead.
import { lintFigureScene } from '../../../research-harness/research-figures-lint.mjs'
import {
  FIGURE_PREVIEW_DPI,
  FIGURE_PRINT_DPI,
  figureLintMarks,
  lintOverlaySvg,
  rasterDraftPdf,
  rasterPreviewProblem,
  rgbaIsBlank
} from '../../../research-harness/research-figures-raster.mjs'
import { FigureHostError } from './figure-host-errors'
import { figureSceneSvg, type ExcalidrawExportApi } from './figure-host-export'
import type { FigureRasterizer } from './figure-host-raster'

/** The preview's pixels per scene unit (a unit is 1/144 in). */
const PREVIEW_PX_PER_UNIT = FIGURE_PREVIEW_DPI / 144

export type FigureHostRender = {
  png: Uint8Array
  widthPx: number
  heightPx: number
  print: Uint8Array
  printDpi: number
  lint: { png: Uint8Array; count: number } | null
  /** One page the figure's printed size holding the preview: a draft, not vector. */
  pdf: Uint8Array
}

const pixels = (inches: number, dpi: number): number => Math.max(1, Math.ceil(inches * dpi - 1e-6))

/** Renders one scene file's text; throws a FigureHostError when the result cannot be trusted. */
export async function renderFigureOnHost(
  deps: { excalidraw: ExcalidrawExportApi; raster: FigureRasterizer },
  sceneText: string
): Promise<FigureHostRender> {
  const figure = await figureSceneSvg(deps.excalidraw, sceneText)
  const preview = deps.raster.render(
    figure.svg,
    pixels(figure.widthIn, FIGURE_PREVIEW_DPI),
    pixels(figure.heightIn, FIGURE_PREVIEW_DPI)
  )
  const problem = rasterPreviewProblem({
    elements: figure.elements,
    width: preview.width,
    height: preview.height,
    blank: () => rgbaIsBlank(preview.rgba),
    pxPerUnit: PREVIEW_PX_PER_UNIT
  })
  if (problem) {
    throw new FigureHostError('blank', `Aster drew nothing usable: ${problem}`, false)
  }
  const print = deps.raster.render(
    figure.svg,
    pixels(figure.widthIn, FIGURE_PRINT_DPI),
    pixels(figure.heightIn, FIGURE_PRINT_DPI)
  )
  const findings = lintFigureScene(JSON.parse(sceneText))
  const count = findings.errors.length + findings.warnings.length
  const lint = count
    ? {
        count,
        png: deps.raster.render(
          lintOverlaySvg(figureLintMarks(figure.elements, findings, FIGURE_PREVIEW_DPI), {
            width: preview.width,
            height: preview.height,
            dpi: FIGURE_PREVIEW_DPI,
            image: `data:image/png;base64,${Buffer.from(preview.png).toString('base64')}`
          }),
          preview.width,
          preview.height
        ).png
      }
    : null
  return {
    png: preview.png,
    widthPx: preview.width,
    heightPx: preview.height,
    print: print.png,
    printDpi: FIGURE_PRINT_DPI,
    lint,
    pdf: rasterDraftPdf({
      rgba: preview.rgba,
      width: preview.width,
      height: preview.height,
      widthIn: figure.widthIn,
      heightIn: figure.heightIn
    })
  }
}
