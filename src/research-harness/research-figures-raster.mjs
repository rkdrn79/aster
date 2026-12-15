// What Aster's figure renderers share besides drawing the scene: where lint findings sit on a
// preview and the red marks laid over it (as an SVG, for a renderer with no canvas), whether a
// preview can stand for its scene (a blank page, or one far smaller than the page, is a failed
// render), text widths for a stand-in canvas, and a one-page PDF around a raster preview (the
// server renderer's draft until Aster on the person's computer prints the vector one).
import { deflateSync } from 'node:zlib'
import { PAGE_FRAME_ID, figurePage } from './research-figures-model.mjs'
import { MONO_FONT, PAPER_FONT, ROUNDED_FONT, measureText } from './research-figures-text.mjs'
import { PAPER_SERIF } from './research-figures-paper-fonts.mjs'

// Why 216: a double-column figure (6.75 in) comes out about 1460 px wide, enough to read 7 pt text.
export const FIGURE_PREVIEW_DPI = 216
// Why 150: the figure at about the size it has on paper, where small labels stop being legible.
export const FIGURE_PRINT_DPI = 150
// Why 144: the PDF page is the page frame at 144 scene units per inch.
const UNITS_PER_INCH = 144
// Why: an export without a page frame keeps 16 units around the drawing.
const LOOSE_PADDING = 16
/** A preview narrower or shorter than this share of the page is taken to be a failed export. */
const MIN_SIZE_SHARE = 0.6
/** A pixel lighter than this in every channel counts as the white of the page. */
const WHITE_AT_LEAST = 250
const MARK_RED = '#d00000'
/** Liberation Sans' ascent in font sizes: where a line whose top is at y has its baseline. */
const MARK_ASCENT = 0.905

function pointsOf(element) {
  return Array.isArray(element.points)
    ? element.points.flatMap((point) =>
        Array.isArray(point) && typeof point[0] === 'number' && typeof point[1] === 'number'
          ? [[element.x + point[0], element.y + point[1]]]
          : []
      )
    : []
}

function boundsOf(element) {
  const points = pointsOf(element)
  if (points.length) {
    const xs = points.map((point) => point[0])
    const ys = points.map((point) => point[1])
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      right: Math.max(...xs),
      bottom: Math.max(...ys)
    }
  }
  const x = Math.min(element.x, element.x + element.width)
  const y = Math.min(element.y, element.y + element.height)
  return { x, y, right: x + Math.abs(element.width), bottom: y + Math.abs(element.height) }
}

/**
 * Where each finding's element sits on the preview, in pixels at `dpi`, one mark per element with
 * all its codes, and one per region a finding names (an empty stretch); findings about the whole
 * page or a file come back as `page` codes. The same rule the desktop's canvas marks follow.
 */
export function figureLintMarks(elements, findings, dpi) {
  const live = elements.filter((element) => !element.isDeleted)
  const frame = live.find((element) => element.id === PAGE_FRAME_ID)
  const all = live.filter((element) => element.type !== 'frame').map(boundsOf)
  const origin = frame
    ? { x: frame.x, y: frame.y }
    : {
        x: Math.min(...all.map((box) => box.x)) - LOOSE_PADDING,
        y: Math.min(...all.map((box) => box.y)) - LOOSE_PADDING
      }
  const scale = dpi / UNITS_PER_INCH
  const byId = new Map()
  const page = new Set()
  const regions = []
  const add = (finding, error) => {
    if (finding.regions?.length) {
      for (const region of finding.regions) {
        regions.push({
          x: (region.x - origin.x) * scale,
          y: (region.y - origin.y) * scale,
          width: region.width * scale,
          height: region.height * scale,
          codes: [finding.code],
          error
        })
      }
      return
    }
    const element = finding.id ? live.find((item) => item.id === finding.id) : undefined
    if (!element || element.id === PAGE_FRAME_ID) {
      page.add(finding.code)
      return
    }
    const known = byId.get(element.id)
    if (known) {
      known.codes = [...new Set([...known.codes, finding.code])]
      known.error ||= error
      return
    }
    const box = boundsOf(element)
    byId.set(element.id, {
      x: (box.x - origin.x) * scale,
      y: (box.y - origin.y) * scale,
      width: (box.right - box.x) * scale,
      height: (box.bottom - box.y) * scale,
      codes: [finding.code],
      error
    })
  }
  findings.errors.forEach((finding) => add(finding, true))
  findings.warnings.forEach((finding) => add(finding, false))
  return { marks: [...byId.values(), ...regions], page: [...page] }
}

const round = (value) => Math.round(value * 100) / 100
const escapeXml = (text) =>
  String(text).replace(
    /[<>&"]/g,
    (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[char]
  )

/**
 * The lint marks as an SVG the preview's size: a red box around each element the lint names and
 * its codes beside it, solid for errors and dashed for warnings, page-wide codes along the top.
 * `image` (a data URL of the preview) goes underneath, so one rasterisation gives the lint PNG.
 */
export function lintOverlaySvg(marks, { width, height, dpi, image = null }) {
  const unit = dpi / 150
  const pad = 4 * unit
  const size = Math.round(13 * unit)
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
  ]
  if (image) {
    parts.push(`<image href="${String(image)}" x="0" y="0" width="${width}" height="${height}"/>`)
  }
  const tag = (text, x, y) => {
    const tagWidth = measureText(text, size, PAPER_FONT).width + 8 * unit
    const tagHeight = 18 * unit
    const left = Math.max(0, Math.min(x, width - tagWidth))
    const top = Math.max(0, Math.min(y, height - tagHeight))
    parts.push(
      `<rect x="${round(left)}" y="${round(top)}" width="${round(tagWidth)}" height="${round(tagHeight)}" fill="#ffffff" stroke="${MARK_RED}" stroke-width="${round(1.5 * unit)}"/>`,
      `<text x="${round(left + 4 * unit)}" y="${round(top + 3 * unit + MARK_ASCENT * size)}" font-family="Liberation Sans" font-size="${size}" fill="${MARK_RED}">${escapeXml(text)}</text>`
    )
  }
  for (const mark of marks.marks) {
    const dash = mark.error ? '' : ` stroke-dasharray="${round(6 * unit)} ${round(4 * unit)}"`
    parts.push(
      `<rect x="${round(mark.x - pad)}" y="${round(mark.y - pad)}" width="${round(mark.width + pad * 2)}" height="${round(mark.height + pad * 2)}" fill="none" stroke="${MARK_RED}" stroke-width="${round(2 * unit)}"${dash}/>`
    )
    tag(mark.codes.join(', '), mark.x - pad, mark.y - pad - 20 * unit)
  }
  if (marks.page.length) {
    tag(`page: ${marks.page.join(', ')}`, 4 * unit, 4 * unit)
  }
  parts.push('</svg>')
  return parts.join('')
}

/** True when every pixel is the white of the page (RGBA bytes). */
export function rgbaIsBlank(rgba) {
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

/** Elements that print something: not deleted, and not the page frame or an area's outline. */
export function drawableCount(elements) {
  return elements.filter((element) => element.isDeleted !== true && element.type !== 'frame').length
}

/**
 * Why a preview cannot stand for a scene, or null when it can: far smaller than the page (the
 * drawing was lost), or blank although the file holds drawn elements. The desktop's own check.
 */
export function rasterPreviewProblem({ elements, width, height, blank, pxPerUnit }) {
  const page = figurePage(elements)
  const expected = page
    ? { width: Math.round(page.width * pxPerUnit), height: Math.round(page.height * pxPerUnit) }
    : null
  if (
    expected &&
    (width < expected.width * MIN_SIZE_SHARE || height < expected.height * MIN_SIZE_SHARE)
  ) {
    return `the export came out ${width} × ${height} px although the page is about ${expected.width} × ${expected.height}, so the drawing was lost`
  }
  const drawn = drawableCount(elements)
  if (drawn > 0 && blank()) {
    return `the page came out blank although the file holds ${drawn} drawn element${drawn === 1 ? '' : 's'} (look for elements outside the page, with a NaN or zero size, or fully transparent)`
  }
  return null
}

const CANVAS_FAMILIES = new Map([
  ['Liberation Sans', PAPER_FONT],
  ['Helvetica', PAPER_FONT],
  ['Nunito', ROUNDED_FONT],
  ['Cascadia', MONO_FONT],
  [PAPER_SERIF.cm.name, PAPER_SERIF.cm.id],
  [PAPER_SERIF.times.name, PAPER_SERIF.times.id]
])

/**
 * A canvas `measureText` width for a CSS font such as `20px Nunito, Xiaolai`, from the kit's own
 * advance tables (the faces Excalidraw lays figure text out in); other families measure as the
 * paper font. For a renderer with no real canvas.
 */
export function canvasTextWidth(font, text) {
  const match = /(\d+(?:\.\d+)?)px\s+([^,]+)/.exec(String(font))
  const size = match ? Number(match[1]) : 10
  const family = match ? match[2].trim().replace(/^["']|["']$/g, '') : ''
  return measureText(String(text), size, CANVAS_FAMILIES.get(family) ?? PAPER_FONT).width
}

/**
 * A one-page PDF exactly `widthIn` × `heightIn` holding the image (premultiplied RGBA, as resvg
 * gives it) on white: no vector text or shapes, so a stand-in until the vector PDF is printed.
 */
export function rasterDraftPdf({ rgba, width, height, widthIn, heightIn }) {
  const rgb = Buffer.alloc(width * height * 3)
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const white = 255 - rgba[pixel * 4 + 3]
    rgb[pixel * 3] = Math.min(255, rgba[pixel * 4] + white)
    rgb[pixel * 3 + 1] = Math.min(255, rgba[pixel * 4 + 1] + white)
    rgb[pixel * 3 + 2] = Math.min(255, rgba[pixel * 4 + 2] + white)
  }
  const image = deflateSync(rgb)
  const pageWidth = Math.round(widthIn * 72 * 1000) / 1000
  const pageHeight = Math.round(heightIn * 72 * 1000) / 1000
  const content = Buffer.from(`q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Im0 Do Q\n`)
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`
    ),
    Buffer.concat([
      Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.length} >>\nstream\n`
      ),
      image,
      Buffer.from('\nendstream')
    ]),
    Buffer.concat([
      Buffer.from(`<< /Length ${content.length} >>\nstream\n`),
      content,
      Buffer.from('endstream')
    ]),
    Buffer.from('<< /Producer (Aster server renderer, raster draft) >>')
  ]
  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')]
  let offset = chunks[0].length
  const offsets = []
  objects.forEach((body, index) => {
    const chunk = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`),
      body,
      Buffer.from('\nendobj\n')
    ])
    offsets.push(offset)
    chunks.push(chunk)
    offset += chunk.length
  })
  const xref = [
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`,
    ...offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${offset}\n%%EOF\n`
  ].join('')
  chunks.push(Buffer.from(xref))
  return new Uint8Array(Buffer.concat(chunks))
}
