import type { FigureFinding } from './research-figures-lint.mjs'
import type { FigureElement } from './research-figures-model.mjs'

export const FIGURE_PREVIEW_DPI: number
export const FIGURE_PRINT_DPI: number

export type FigureLintMark = {
  x: number
  y: number
  width: number
  height: number
  codes: string[]
  error: boolean
}
export type FigureLintMarks = { marks: FigureLintMark[]; page: string[] }

export function figureLintMarks(
  elements: readonly FigureElement[],
  findings: { errors: FigureFinding[]; warnings: FigureFinding[] },
  dpi: number
): FigureLintMarks
export function lintOverlaySvg(
  marks: FigureLintMarks,
  options: { width: number; height: number; dpi: number; image?: string | null }
): string
export function rgbaIsBlank(rgba: ArrayLike<number>): boolean
export function drawableCount(elements: readonly { type: string; isDeleted?: boolean }[]): number
export function rasterPreviewProblem(input: {
  elements: readonly FigureElement[]
  width: number
  height: number
  blank: () => boolean
  pxPerUnit: number
}): string | null
export function canvasTextWidth(font: string, text: string): number
export function rasterDraftPdf(input: {
  rgba: ArrayLike<number>
  width: number
  height: number
  widthIn: number
  heightIn: number
}): Uint8Array
