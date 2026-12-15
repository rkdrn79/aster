// The raster helpers the server's figure renderer shares: lint marks and their SVG overlay, the
// blank and size checks a preview must pass, canvas text widths, and the one-page draft PDF.
import assert from 'node:assert/strict'
import test from 'node:test'
import { inflateSync } from 'node:zlib'
import { newFigureScene } from './research-figures-model.mjs'
import {
  canvasTextWidth,
  figureLintMarks,
  lintOverlaySvg,
  rasterDraftPdf,
  rasterPreviewProblem,
  rgbaIsBlank
} from './research-figures-raster.mjs'
import { measureText } from './research-figures-text.mjs'

const page = () => newFigureScene({ widthIn: 3.25, heightIn: 2 }).elements
const box = { id: 'enc', type: 'rectangle', x: 20, y: 30, width: 100, height: 40, isDeleted: false }

test('a finding is boxed where its element sits on the page, codes merged per element', () => {
  const elements = [...page(), box]
  const marks = figureLintMarks(
    elements,
    {
      errors: [{ code: 'overlap', id: 'enc', message: '' }],
      warnings: [
        { code: 'tiny-text', id: 'enc', message: '' },
        { code: 'page-size', id: null, message: '' },
        {
          code: 'empty-region',
          id: null,
          message: '',
          regions: [{ x: 0, y: 0, width: 10, height: 10 }]
        }
      ]
    },
    216
  )
  const frame = elements.find((element) => element.type === 'frame')
  const scale = 216 / 144
  assert.deepEqual(marks.page, ['page-size'])
  assert.equal(marks.marks.length, 2)
  assert.deepEqual(marks.marks[0], {
    x: (20 - frame.x) * scale,
    y: (30 - frame.y) * scale,
    width: 150,
    height: 60,
    codes: ['overlap', 'tiny-text'],
    error: true
  })
  assert.equal(marks.marks[1].codes[0], 'empty-region')
  assert.equal(marks.marks[1].error, false)
})

test('the overlay draws solid boxes for errors, dashed ones for warnings, over the preview', () => {
  const svg = lintOverlaySvg(
    {
      marks: [
        { x: 10, y: 40, width: 50, height: 20, codes: ['overlap'], error: true },
        { x: 80, y: 40, width: 50, height: 20, codes: ['tiny-text <b>'], error: false }
      ],
      page: ['page-size']
    },
    { width: 300, height: 200, dpi: 216, image: 'data:image/png;base64,AAAA' }
  )
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="300" height="200"/)
  assert.match(svg, /<image href="data:image\/png;base64,AAAA"/)
  assert.equal((svg.match(/stroke-dasharray/g) ?? []).length, 1)
  assert.match(svg, />overlap<\/text>/)
  assert.match(svg, />tiny-text &lt;b&gt;<\/text>/, 'codes are escaped')
  assert.match(svg, />page: page-size<\/text>/)
})

test('a preview that is white, or far smaller than the page, cannot stand for a drawn scene', () => {
  assert.equal(rgbaIsBlank(new Uint8Array([255, 255, 255, 255, 252, 251, 255, 255])), true)
  assert.equal(rgbaIsBlank(new Uint8Array([255, 255, 255, 255, 30, 30, 30, 255])), false)
  const elements = [...page(), box]
  const fine = { elements, width: 702, height: 432, blank: () => false, pxPerUnit: 1.5 }
  assert.equal(rasterPreviewProblem(fine), null)
  assert.match(rasterPreviewProblem({ ...fine, width: 49, height: 49 }), /came out 49 × 49 px/)
  assert.match(rasterPreviewProblem({ ...fine, blank: () => true }), /blank although .* 1 drawn/)
  assert.equal(rasterPreviewProblem({ ...fine, elements: page(), blank: () => true }), null)
})

test('a stand-in canvas measures text in the face the CSS font names', () => {
  assert.equal(
    canvasTextWidth('20px Nunito, Xiaolai', 'Encoder'),
    measureText('Encoder', 20, 6).width
  )
  assert.equal(
    canvasTextWidth('16px Latin Modern Roman, Segoe UI Emoji', 'z'),
    measureText('z', 16, 20).width
  )
  assert.equal(canvasTextWidth('14px Helvetica', 'abc'), measureText('abc', 14, 9).width)
})

test('the draft PDF is one page the figure size holding the preview on white', () => {
  // A 2 × 1 image: one opaque black pixel, one fully transparent (premultiplied) pixel.
  const pdf = Buffer.from(
    rasterDraftPdf({
      rgba: new Uint8Array([0, 0, 0, 255, 0, 0, 0, 0]),
      width: 2,
      height: 1,
      widthIn: 3.25,
      heightIn: 2
    })
  )
  const text = pdf.toString('latin1')
  assert.match(text, /^%PDF-1\.4/)
  assert.match(text, /\/MediaBox \[0 0 234 144\]/)
  assert.match(text, /\/Width 2 \/Height 1 \/ColorSpace \/DeviceRGB/)
  assert.match(text, /\/Count 1/)
  const start = Number(/startxref\n(\d+)/.exec(text)[1])
  assert.ok(text.slice(start).startsWith('xref\n0 7\n'))
  for (const [index, offset] of [
    ...text.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)
  ].entries()) {
    assert.ok(text.slice(Number(offset[1])).startsWith(`${index + 1} 0 obj`), `object ${index + 1}`)
  }
  const stream = /\/Length (\d+) >>\nstream\n/.exec(text)
  const begin = stream.index + stream[0].length
  const pixels = inflateSync(pdf.subarray(begin, begin + Number(stream[1])))
  assert.deepEqual([...pixels], [0, 0, 0, 255, 255, 255])
})
