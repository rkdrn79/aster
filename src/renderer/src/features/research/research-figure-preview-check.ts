import {
  figurePage,
  type FigureElement
} from '../../../../research-harness/research-figures-model.mjs'
import { RenderTimeoutError } from './research-figure-render-queue'

// Checks on a figure's preview before it is written and before an old one is trusted. A preview
// is the agent's eyes: a blank or tiny one that looks current is worse than none.

/** A preview narrower or shorter than this share of the page is taken to be a failed export. */
const MIN_SIZE_SHARE = 0.6
/** A pixel lighter than this in every channel counts as the white of the page. */
const WHITE_AT_LEAST = 250

export type FigureRenderFailureKind =
  | 'blank'
  | 'invalid'
  | 'too-large'
  | 'timeout'
  | 'connection'
  | 'write'
  | 'error'

/** What Aster writes into the preview sidecar when it could not draw a scene (see the harness). */
export type FigureRenderFailure = {
  sceneSha256: string
  message: string
  kind: FigureRenderFailureKind
  /** Whether trying again could pass; the harness reports one that could not at once. */
  retryable: boolean
  /** The `figures preview` request this answers, when one asked. */
  requestId?: string
  /** Set when the project's host recorded it (its renderer is not the desktop's). */
  renderer?: 'host'
  at: string
}

/** A render that stopped for a reason the agent can be told in plain words. */
export class FigureRenderError extends Error {
  readonly kind: FigureRenderFailureKind
  readonly retryable: boolean

  constructor(kind: FigureRenderFailureKind, message: string, retryable: boolean) {
    super(message)
    this.name = 'FigureRenderError'
    this.kind = kind
    this.retryable = retryable
  }
}

type ElementLike = { type: string; isDeleted?: boolean }

/** Elements that print something: not deleted, and not the page frame or an area's outline. */
export function drawableElementCount(elements: readonly ElementLike[]): number {
  return elements.filter((element) => element.isDeleted !== true && element.type !== 'frame').length
}

export type PreviewSize = { width: number; height: number }

/** How big the preview of this scene should be: the page frame at `pxPerUnit`, null without one. */
export function expectedPreviewSize(
  elements: readonly FigureElement[],
  pxPerUnit: number
): PreviewSize | null {
  const page = figurePage(elements)
  return page
    ? {
        width: Math.round(page.width * pxPerUnit),
        height: Math.round(page.height * pxPerUnit)
      }
    : null
}

/** Whether a preview of this size is far smaller than the page (an export that lost the drawing). */
export function previewSizeLooksWrong(size: PreviewSize, expected: PreviewSize | null): boolean {
  return (
    expected !== null &&
    (size.width < expected.width * MIN_SIZE_SHARE || size.height < expected.height * MIN_SIZE_SHARE)
  )
}

type SidecarLike = {
  sceneSha256?: unknown
  widthPx?: unknown
  heightPx?: unknown
  failure?: unknown
}

/**
 * Whether a sidecar that names the current scene may be trusted as "this version is rendered".
 * One that records a failure, or a preview far smaller than the page, is not: an older Aster
 * wrote those blank previews with the right hash.
 */
export function previewSidecarSound(
  sidecar: SidecarLike | null,
  elements: readonly FigureElement[],
  pxPerUnit: number
): boolean {
  if (!sidecar || sidecar.failure) {
    return false
  }
  const { widthPx, heightPx } = sidecar
  if (typeof widthPx !== 'number' || typeof heightPx !== 'number') {
    return true
  }
  return !previewSizeLooksWrong(
    { width: widthPx, height: heightPx },
    expectedPreviewSize(elements, pxPerUnit)
  )
}

/** True when every pixel is the white of the page (RGBA bytes, as a canvas gives them). */
export function pixelsAreBlank(rgba: ArrayLike<number>): boolean {
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    if (
      rgba[index + 3] > 0 &&
      (rgba[index] < WHITE_AT_LEAST ||
        rgba[index + 1] < WHITE_AT_LEAST ||
        rgba[index + 2] < WHITE_AT_LEAST)
    ) {
      return false
    }
  }
  return true
}

const STRIP_ROWS = 64

/** Whether a canvas shows nothing but white, read a strip at a time so a big one stays cheap. */
export function canvasIsBlank(canvas: HTMLCanvasElement): boolean {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) {
    return false
  }
  for (let top = 0; top < canvas.height; top += STRIP_ROWS) {
    const rows = Math.min(STRIP_ROWS, canvas.height - top)
    if (!pixelsAreBlank(context.getImageData(0, top, canvas.width, rows).data)) {
      return false
    }
  }
  return true
}

/** Why a preview cannot stand for a scene that has drawable elements, or null when it can. */
export function previewProblem(input: {
  elements: readonly FigureElement[]
  size: PreviewSize
  blank: () => boolean
  pxPerUnit: number
}): string | null {
  const drawn = drawableElementCount(input.elements)
  const expected = expectedPreviewSize(input.elements, input.pxPerUnit)
  if (previewSizeLooksWrong(input.size, expected)) {
    return `the export came out ${input.size.width} × ${input.size.height} px although the page is about ${expected?.width ?? 0} × ${expected?.height ?? 0}, so the drawing was lost`
  }
  if (drawn > 0 && input.blank()) {
    return `the page came out blank although the file holds ${drawn} drawn element${drawn === 1 ? '' : 's'} (look for elements outside the page, with a NaN or zero size, or fully transparent)`
  }
  return null
}

/** The plain reason, kind and retry advice for any error a render ends with. */
export function describeRenderError(error: unknown): {
  message: string
  kind: FigureRenderFailureKind
  retryable: boolean
} {
  if (error instanceof FigureRenderError) {
    return { message: error.message, kind: error.kind, retryable: error.retryable }
  }
  if (error instanceof RenderTimeoutError) {
    const minutes = Math.max(1, Math.round(error.afterMs / 60_000))
    return {
      message: `the render did not finish within ${minutes} minute${minutes === 1 ? '' : 's'} (the project's host or the link is slow, or Aster was busy)`,
      kind: 'timeout',
      retryable: true
    }
  }
  const raw = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').trim()
  const message = raw.length > 300 ? `${raw.slice(0, 297)}...` : raw
  if (/too large|exceeds|limit is|max(imum)? size/i.test(raw)) {
    return {
      message: `a file was too large to move: ${message}`,
      kind: 'too-large',
      retryable: false
    }
  }
  if (/timed? ?out|timeout/i.test(raw)) {
    return { message: `the host answered too slowly: ${message}`, kind: 'timeout', retryable: true }
  }
  if (/not connected|disconnected|connection|ECONN|socket|network|offline|closed/i.test(raw)) {
    return {
      message: `the connection to the project's host dropped: ${message}`,
      kind: 'connection',
      retryable: true
    }
  }
  return { message: message || 'an unknown error', kind: 'error', retryable: true }
}
