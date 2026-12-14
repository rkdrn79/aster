import { describe, expect, it } from 'vitest'
import type { FigureElement } from '../../../../research-harness/research-figures-model.mjs'
import { newFigureScene } from '../../../../research-harness/research-figures-model.mjs'
import { RenderTimeoutError } from './research-figure-render-queue'
import {
  FigureRenderError,
  describeRenderError,
  drawableElementCount,
  expectedPreviewSize,
  pixelsAreBlank,
  previewProblem,
  previewSidecarSound,
  previewSizeLooksWrong
} from './research-figure-preview-check'

const PX = 1.5

/** An empty page of 6.75 × 2.5 in, as the real motivation figure has. */
function emptyPage(): FigureElement[] {
  return newFigureScene({ widthIn: 6.75, heightIn: 2.5 }).elements
}

function withBoxes(count: number): FigureElement[] {
  const boxes = Array.from({ length: count }, (_, index) => ({
    id: `box-${String(index)}`,
    type: 'rectangle',
    x: 10 + index * 20,
    y: 10,
    width: 15,
    height: 15
  }))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a minimal rectangle; these checks read only id, type and geometry.
  return [...emptyPage(), ...(boxes as unknown as FigureElement[])]
}

describe('what a figure draws', () => {
  it('counts what prints: not the page frame, not deleted elements', () => {
    expect(drawableElementCount(emptyPage())).toBe(0)
    expect(drawableElementCount(withBoxes(3))).toBe(3)
    expect(drawableElementCount([{ type: 'rectangle', isDeleted: true }, { type: 'text' }])).toBe(1)
  })

  it('expects a preview the size of the page at the preview scale', () => {
    expect(expectedPreviewSize(emptyPage(), PX)).toEqual({ width: 1458, height: 540 })
    expect(expectedPreviewSize([], PX)).toBeNull()
  })
})

describe('a preview that cannot stand for the scene', () => {
  it('is far smaller than the page', () => {
    const expected = { width: 1458, height: 540 }
    expect(previewSizeLooksWrong({ width: 49, height: 49 }, expected)).toBe(true)
    expect(previewSizeLooksWrong({ width: 1458, height: 540 }, expected)).toBe(false)
    expect(previewSizeLooksWrong({ width: 1300, height: 500 }, expected)).toBe(false)
    expect(previewSizeLooksWrong({ width: 49, height: 49 }, null)).toBe(false)
  })

  it('distrusts the 49 px blank an older Aster stamped with the right hash', () => {
    const blank = { sceneSha256: 'abc', widthPx: 49, heightPx: 49, renderedAt: 't' }
    expect(previewSidecarSound(blank, withBoxes(3), PX)).toBe(false)
    const good = { sceneSha256: 'abc', widthPx: 1458, heightPx: 540, renderedAt: 't' }
    expect(previewSidecarSound(good, withBoxes(3), PX)).toBe(true)
    // An older sidecar without sizes, or a figure without a page, is taken as it is.
    expect(previewSidecarSound({ sceneSha256: 'abc' }, withBoxes(3), PX)).toBe(true)
    expect(previewSidecarSound(blank, [], PX)).toBe(true)
  })

  it('is not trusted when the sidecar records a failure, or is missing', () => {
    expect(previewSidecarSound(null, [], PX)).toBe(false)
    expect(
      previewSidecarSound(
        { sceneSha256: 'abc', widthPx: 1458, heightPx: 540, failure: { message: 'x' } },
        withBoxes(1),
        PX
      )
    ).toBe(false)
  })

  it('reads white pixels as blank and anything with ink as not', () => {
    expect(pixelsAreBlank(new Uint8ClampedArray(4 * 64).fill(255))).toBe(true)
    const inked = new Uint8ClampedArray(4 * 64).fill(255)
    inked[4 * 10] = 30
    expect(pixelsAreBlank(inked)).toBe(false)
    // Transparent pixels show the white page behind them.
    expect(pixelsAreBlank(new Uint8ClampedArray(4 * 64))).toBe(true)
  })

  it('names a lost drawing, and a blank page that should hold elements', () => {
    const base = { elements: withBoxes(2), pxPerUnit: PX }
    expect(previewProblem({ ...base, size: { width: 49, height: 49 }, blank: () => true })).toMatch(
      /came out 49 × 49 px although the page is about 1458 × 540/
    )
    expect(
      previewProblem({ ...base, size: { width: 1458, height: 540 }, blank: () => true })
    ).toMatch(/blank although the file holds 2 drawn elements/)
    expect(
      previewProblem({ ...base, size: { width: 1458, height: 540 }, blank: () => false })
    ).toBeNull()
    // A figure that holds nothing yet may be blank: that is the truth, not a failure.
    expect(
      previewProblem({
        elements: emptyPage(),
        pxPerUnit: PX,
        size: { width: 1458, height: 540 },
        blank: () => true
      })
    ).toBeNull()
  })
})

describe('how a failed render is told', () => {
  it('keeps the kind and retry advice of an error that carries them', () => {
    expect(describeRenderError(new FigureRenderError('blank', 'drew nothing', false))).toEqual({
      message: 'drew nothing',
      kind: 'blank',
      retryable: false
    })
  })

  it('tells the 720 KB write cap as a file too large to move, not worth retrying', () => {
    const told = describeRenderError(
      new Error(
        'File is too large to save to a remote Aster server (7412 KB; the limit is 720 KB).'
      )
    )
    expect(told.kind).toBe('too-large')
    expect(told.retryable).toBe(false)
    expect(told.message).toMatch(/^a file was too large to move/)
  })

  it('tells a timeout, a dropped connection, and anything else as worth a retry', () => {
    expect(describeRenderError(new RenderTimeoutError(300_000))).toMatchObject({
      kind: 'timeout',
      retryable: true,
      message: expect.stringMatching(/did not finish within 5 minutes/)
    })
    expect(describeRenderError(new Error('RPC call timed out')).kind).toBe('timeout')
    expect(describeRenderError(new Error('The host is not connected')).kind).toBe('connection')
    expect(describeRenderError('boom')).toEqual({ message: 'boom', kind: 'error', retryable: true })
  })

  it('keeps an error short enough to read', () => {
    expect(describeRenderError(new Error('x'.repeat(1000))).message.length).toBeLessThan(320)
  })
})
