// SVG to pixels with resvg (WASM, no system libraries or fonts, no file or network access): the
// figure's own faces are handed in as buffers, and the families Excalidraw names are rewritten to
// the names those files carry inside (resvg matches the file's name and ignores @font-face).
import { Resvg, initWasm } from '@resvg/resvg-wasm'
import { createHash } from 'node:crypto'

/**
 * Excalidraw's CSS family names whose bundled file declares another family (its typographic
 * family, or its family when it has none); the rest already match.
 */
const FONT_NAMES: Readonly<Record<string, string>> = {
  // Why: Excalidraw's "Normal" family; the desktop draws it in Liberation Sans too.
  Helvetica: 'Liberation Sans',
  Nunito: 'Nunito ExtraLight',
  Cascadia: 'Cascadia Code'
}

/** The family each bundled file serves, by the start of its file name. */
const FILE_FAMILIES: readonly (readonly [prefix: string, family: string])[] = [
  ['LiberationSans', 'Liberation Sans'],
  ['Nunito', 'Nunito ExtraLight'],
  ['Excalifont', 'Excalifont'],
  ['Virgil', 'Virgil'],
  ['CascadiaCode', 'Cascadia Code'],
  ['lmroman', 'Latin Modern Roman'],
  ['texgyretermes', 'TeX Gyre Termes']
]

/** What every text falls back to: the paper font. */
const FALLBACK_FAMILY = 'Liberation Sans'

export type FigureFontFile = { name: string; data: Uint8Array }

/** The family a bundled font file serves, or null for a file this renderer does not know. */
export function fontFileFamily(name: string): string | null {
  return FILE_FAMILIES.find(([prefix]) => name.startsWith(prefix))?.[1] ?? null
}

/** The families of an Excalidraw SVG renamed to the bundled files' own names. */
export function rasterFontFamilies(svg: string): string {
  return svg.replace(/font-family="([^"]*)"/g, (_match, list: string) => {
    const names = list
      .split(',')
      .map((name) => name.trim().replace(/^['"]|['"]$/g, ''))
      .map((name) => FONT_NAMES[name] ?? name)
    return `font-family="${[...new Set(names)].join(', ')}"`
  })
}

/** Every family an SVG's text names. */
export function svgFamilies(svg: string): Set<string> {
  const families = new Set<string>()
  for (const match of svg.matchAll(/font-family="([^"]*)"/g)) {
    for (const name of match[1].split(',')) {
      families.add(name.trim().replace(/^['"]|['"]$/g, ''))
    }
  }
  return families
}

/**
 * Excalidraw places each picture as `<use href="#id" width height>` of a `<symbol>` that holds one
 * `<image width="100%" height="100%">`; resvg sizes such a symbol (it has no viewBox) to nothing,
 * so every picture would vanish. Each use becomes that image at the use's own size instead.
 */
export function inlineSymbolImages(svg: string): string {
  const images = new Map<string, { href: string; fit: string }>()
  for (const match of svg.matchAll(
    /<symbol id="([^"]+)"([^>]*)>\s*<image\b([^>]*?)\/?>(?:<\/image>)?\s*<\/symbol>/g
  )) {
    const href = /\bhref="([^"]*)"/.exec(match[3])?.[1]
    // Why only 100%: a cropped photo's symbol holds the photo at its own size, and the use (with a
    // mask) shows part of it; resvg draws those as Chromium does.
    const fills = /\bwidth="100%"/.test(match[3]) && /\bheight="100%"/.test(match[3])
    if (href !== undefined && fills && !/\bviewBox=/.test(match[2])) {
      const fit = /\bpreserveAspectRatio="([^"]*)"/.exec(match[3])?.[1] ?? 'none'
      images.set(match[1], { href, fit })
    }
  }
  if (!images.size) {
    return svg
  }
  return svg.replace(
    /<use href="#([^"]+)"([^>]*?)\/?>(?:<\/use>)?/g,
    (whole, id: string, rest: string) => {
      const image = images.get(id)
      return image
        ? `<image href="${image.href}" preserveAspectRatio="${image.fit}"${rest}></image>`
        : whole
    }
  )
}

/**
 * Pictures that are SVGs holding photos (the kit's perspective planes, illustrations): resvg loads
 * no image inside an SVG image, so their photos would vanish. Each such picture is drawn to a PNG
 * first, at the pixels it covers (`scale` pixels per unit of the outer drawing), and used instead.
 */
export function flattenPhotoPictures(
  svg: string,
  scale: number,
  draw: (inner: string, width: number) => Uint8Array
): string {
  return svg.replace(
    /<image href="data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)"([^>]*)>/g,
    (whole, data: string, rest: string) => {
      const inner = Buffer.from(data, 'base64').toString('utf8')
      const width = Number(/\swidth="([\d.]+)"/.exec(rest)?.[1])
      if (!/<image\b/.test(inner) || !(width > 0)) {
        return whole
      }
      const png = draw(inner, Math.max(1, Math.ceil(width * scale)))
      return `<image href="data:image/png;base64,${Buffer.from(png).toString('base64')}"${rest}>`
    }
  )
}

/** How far the largest `<use>` of `id` scales it (1 when one is not scaled by a matrix). */
function largestUseScale(svg: string, id: string): number {
  let largest = 0
  for (const use of svg.matchAll(/<use\b[^>]*>/g)) {
    if (!use[0].includes(`href="#${id}"`)) {
      continue
    }
    const matrix = /\btransform="matrix\(([^)]*)\)"/
      .exec(use[0])?.[1]
      .split(/[\s,]+/)
      .map(Number)
    largest = Math.max(
      largest,
      matrix && matrix.length === 6
        ? Math.max(Math.hypot(matrix[0], matrix[1]), Math.hypot(matrix[2], matrix[3]))
        : 1
    )
  }
  return largest
}

/**
 * Photos an SVG picture shows through many clipped `<use>`s (the kit's perspective planes draw one
 * photo as hundreds of strips): resvg decodes the photo once per use, so each is first shrunk to
 * about the pixels it is shown at (`pixelsPerUnit` of the picture), which keeps the render quick.
 */
export function shrinkReusedPhotos(
  svg: string,
  pixelsPerUnit: number,
  draw: (svg: string) => Uint8Array
): string {
  return svg.replace(
    /<image id="([^"]+)" href="(data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+)"([^>]*)>/g,
    (whole, id: string, href: string, rest: string) => {
      const width = Number(/\swidth="([\d.]+)"/.exec(rest)?.[1])
      const height = Number(/\sheight="([\d.]+)"/.exec(rest)?.[1])
      const scale = largestUseScale(svg, id)
      if (!(width > 0) || !(height > 0) || scale === 0) {
        return whole
      }
      // Why 1.5 times: headroom for strips drawn at a slant, which need a little more detail.
      const shown = Math.ceil(width * scale * pixelsPerUnit * 1.5)
      if (shown >= width * 0.8) {
        return whole
      }
      const small = Math.max(1, Math.round((height * shown) / width))
      const png = draw(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${shown}" height="${small}"><image href="${href}" width="${shown}" height="${small}" preserveAspectRatio="none"/></svg>`
      )
      return `<image id="${id}" href="data:image/png;base64,${Buffer.from(png).toString('base64')}"${rest}>`
    }
  )
}

/** The width of an SVG's viewBox (its drawing units), or null without one. */
function viewBoxWidth(svg: string): number | null {
  const open = /<svg\b[^>]*>/.exec(svg)?.[0] ?? ''
  const width = Number(/\bviewBox="[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)/.exec(open)?.[1])
  return width > 0 ? width : null
}

/** The root element sized to exactly `width` × `height` pixels; its viewBox scales the drawing. */
export function sizedSvg(svg: string, width: number, height: number): string {
  return svg.replace(/<svg\b[^>]*>/, (open) =>
    open
      .replace(/\swidth="[^"]*"/, '')
      .replace(/\sheight="[^"]*"/, '')
      .replace(/^<svg/, `<svg width="${width}" height="${height}"`)
  )
}

export type RasterImage = {
  png: Uint8Array
  /** Premultiplied RGBA, row by row (on white, so every pixel is opaque). */
  rgba: Uint8Array
  width: number
  height: number
}

export type FigureRasterizer = {
  /** Draws `svg` at exactly `width` × `height` on white. */
  render: (svg: string, width: number, height: number) => RasterImage
}

let wasmReady: Promise<void> | null = null

/** Flattened pictures kept between renders: an agent redraws a figure, rarely its illustrations. */
const PICTURE_CACHE_BYTES = 48 * 1024 * 1024

/**
 * Remembers each flattened picture by its content, drawn at the largest width asked for so far; a
 * smaller ask (the print size after the preview) reuses it, as the outer render scales it down.
 */
export function createPictureCache(limitBytes = PICTURE_CACHE_BYTES) {
  const entries = new Map<string, { width: number; png: Uint8Array }>()
  let bytes = 0
  return (inner: string, width: number, draw: () => Uint8Array): Uint8Array => {
    const key = createHash('sha256').update(inner).digest('hex')
    const known = entries.get(key)
    if (known && known.width >= width) {
      entries.delete(key)
      entries.set(key, known)
      return known.png
    }
    const png = draw()
    if (known) {
      bytes -= known.png.length
      entries.delete(key)
    }
    entries.set(key, { width, png })
    bytes += png.length
    for (const [oldest, entry] of entries) {
      if (bytes <= limitBytes) {
        break
      }
      entries.delete(oldest)
      bytes -= entry.png.length
    }
    return png
  }
}

/** Loads resvg's WASM once per thread, then rasterises with the given font files. */
export async function createFigureRasterizer(
  wasm: Uint8Array,
  files: readonly FigureFontFile[]
): Promise<FigureRasterizer> {
  wasmReady ??= initWasm(wasm)
  await wasmReady
  const fonts = files.flatMap((file) => {
    const family = fontFileFamily(file.name)
    return family ? [{ family, data: file.data }] : []
  })
  const pictures = createPictureCache()
  const draw = (svg: string, fitTo: { mode: 'width'; value: number } | null): RasterImage => {
    // Why only the faces the text names: resvg reads every buffer it is given on each render,
    // which for all of them costs more than drawing the figure.
    const used = svgFamilies(svg)
    used.add(FALLBACK_FAMILY)
    const resvg = new Resvg(svg, {
      background: '#ffffff',
      ...(fitTo ? { fitTo } : {}),
      font: {
        fontBuffers: fonts.filter((font) => used.has(font.family)).map((font) => font.data),
        defaultFontFamily: FALLBACK_FAMILY,
        sansSerifFamily: FALLBACK_FAMILY,
        serifFamily: 'Latin Modern Roman',
        monospaceFamily: 'Cascadia Code'
      },
      // Why: smooth, unhinted shapes and text, as Chromium prints them into the PDF.
      shapeRendering: 2,
      textRendering: 2
    })
    try {
      const image = resvg.render()
      try {
        return {
          png: image.asPng(),
          rgba: new Uint8Array(image.pixels),
          width: image.width,
          height: image.height
        }
      } finally {
        image.free()
      }
    } finally {
      resvg.free()
    }
  }
  return {
    render: (svg, width, height) => {
      const source = rasterFontFamilies(inlineSymbolImages(svg))
      const scale = width / (viewBoxWidth(source) ?? width)
      const flat = flattenPhotoPictures(source, scale, (inner, pixels) =>
        pictures(inner, pixels, () => {
          const perUnit = pixels / (viewBoxWidth(inner) ?? pixels)
          const quick = shrinkReusedPhotos(inner, perUnit, (photo) => draw(photo, null).png)
          return draw(rasterFontFamilies(quick), { mode: 'width', value: pixels }).png
        })
      )
      return draw(sizedSvg(flat, width, height), null)
    }
  }
}
