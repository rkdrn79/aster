import { describe, expect, it } from 'vitest'
import {
  createPictureCache,
  flattenPhotoPictures,
  fontFileFamily,
  inlineSymbolImages,
  rasterFontFamilies,
  shrinkReusedPhotos,
  sizedSvg,
  svgFamilies
} from './figure-host-raster'

const b64 = (text: string): string => Buffer.from(text).toString('base64')

describe('preparing an Excalidraw SVG for resvg', () => {
  it('names each family as its bundled file does, and finds the families text uses', () => {
    const svg = rasterFontFamilies(
      '<text font-family="Nunito, Xiaolai, Segoe UI Emoji">a</text><text font-family="Cascadia">b</text><text font-family="Latin Modern Roman">c</text>'
    )
    expect(svg).toContain('font-family="Nunito ExtraLight, Xiaolai, Segoe UI Emoji"')
    expect(svg).toContain('font-family="Cascadia Code"')
    expect(svg).toContain('font-family="Latin Modern Roman"')
    expect([...svgFamilies(svg)]).toEqual([
      'Nunito ExtraLight',
      'Xiaolai',
      'Segoe UI Emoji',
      'Cascadia Code',
      'Latin Modern Roman'
    ])
    expect(fontFileFamily('lmroman10-regular.otf')).toBe('Latin Modern Roman')
    expect(fontFileFamily('Nunito-Regular.ttf')).toBe('Nunito ExtraLight')
    expect(fontFileFamily('OFL.txt')).toBeNull()
  })

  it('sizes the root to the exact pixels, keeping its viewBox', () => {
    expect(
      sizedSvg(
        '<svg version="1.1" viewBox="0 0 972 274" width="972" height="274"><g/></svg>',
        1458,
        411
      )
    ).toBe('<svg width="1458" height="411" version="1.1" viewBox="0 0 972 274"><g/></svg>')
  })

  it('draws a placed picture at its use size, but leaves a cropped photo to its mask', () => {
    const svg = [
      '<defs><symbol id="image-a"><image href="data:image/png;base64,AAA" preserveAspectRatio="none" width="100%" height="100%"></image></symbol>',
      '<symbol id="image-crop-b"><image href="data:image/jpeg;base64,BBB" preserveAspectRatio="none" width="155.9" height="104"></image></symbol></defs>',
      '<g transform="translate(16 76)"><use href="#image-a" width="104" height="52" opacity="0.6"></use></g>',
      '<g mask="url(#m)"><use href="#image-crop-b" width="129.9" height="104" opacity="1"></use></g>'
    ].join('')
    const inlined = inlineSymbolImages(svg)
    expect(inlined).toContain(
      '<g transform="translate(16 76)"><image href="data:image/png;base64,AAA" preserveAspectRatio="none" width="104" height="52" opacity="0.6"></image></g>'
    )
    expect(inlined).toContain(
      '<use href="#image-crop-b" width="129.9" height="104" opacity="1"></use>'
    )
  })

  it('draws an SVG picture that holds photos to a PNG at the pixels it covers', () => {
    const withPhoto = '<svg viewBox="0 0 100 50"><image href="data:image/jpeg;base64,CCC"/></svg>'
    const vector = '<svg viewBox="0 0 10 10"><path d="M0 0L1 1"/></svg>'
    const asked: { inner: string; width: number }[] = []
    const svg = flattenPhotoPictures(
      `<image href="data:image/svg+xml;base64,${b64(withPhoto)}" width="40" height="20"></image><image href="data:image/svg+xml;base64,${b64(vector)}" width="10" height="10"></image>`,
      1.5,
      (inner, width) => {
        asked.push({ inner, width })
        return new Uint8Array([1, 2, 3])
      }
    )
    expect(asked).toEqual([{ inner: withPhoto, width: 60 }])
    expect(svg).toContain('<image href="data:image/png;base64,AQID" width="40" height="20">')
    expect(svg).toContain(`data:image/svg+xml;base64,${b64(vector)}`)
  })

  it('shrinks a photo drawn through many small uses to about the pixels it is shown at', () => {
    const photo = 'data:image/jpeg;base64,DDDD'
    const svg = [
      `<defs><image id="p" href="${photo}" x="0" y="0" width="1600" height="1000" preserveAspectRatio="none"/></defs>`,
      '<use href="#p" transform="matrix(0.1 0 0 0.1 5 5)"/><use href="#p" transform="matrix(0.12 -0.02 0 0.15 9 9)"/>'
    ].join('')
    const drawn: string[] = []
    const out = shrinkReusedPhotos(svg, 2, (small) => {
      drawn.push(small)
      return new Uint8Array([9])
    })
    // The largest use scales it by 0.15: shown 1600 × 0.15 × 2 px per unit × 1.5 headroom = 720.
    expect(drawn[0]).toContain('width="720" height="450"')
    expect(out).toContain(
      '<image id="p" href="data:image/png;base64,CQ==" x="0" y="0" width="1600" height="1000"'
    )
    // A photo shown near full size is left alone.
    expect(shrinkReusedPhotos(svg, 8, () => new Uint8Array())).toBe(svg)
  })

  it('keeps flattened pictures by content, reusing one drawn at least as large', () => {
    const cache = createPictureCache(10)
    let draws = 0
    const draw = (): Uint8Array => {
      draws += 1
      return new Uint8Array(4)
    }
    cache('a', 200, draw)
    cache('a', 150, draw)
    expect(draws).toBe(1)
    cache('a', 300, draw)
    expect(draws).toBe(2)
    cache('b', 100, draw)
    cache('c', 100, draw)
    // Twelve bytes are over the limit of ten: the oldest ('a') went.
    cache('a', 100, draw)
    expect(draws).toBe(5)
  })
})
