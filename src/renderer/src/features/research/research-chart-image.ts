// A metric chart as a PNG: the plot's SVG with its theme colours spelled out (a standalone image
// cannot read the page's CSS variables), a title and a legend above it, on the theme's background.
import { translate } from '@/i18n/i18n'

export type ChartImageLegendEntry = { name: string; color: string; dash?: string }

const SCALE = 2
const PADDING = 12
const TITLE_HEIGHT = 20
const LEGEND_ROW = 16
const SVG_NS = 'http://www.w3.org/2000/svg'

/** Turns `var(--chart-1)` or any CSS colour into the colour the page paints it with. */
function resolveColor(value: string, property: 'color' | 'backgroundColor' = 'color'): string {
  const probe = document.createElement('span')
  probe.style[property] = value
  probe.style.display = 'none'
  document.body.append(probe)
  const resolved = getComputedStyle(probe)[property]
  probe.remove()
  return resolved
}

const COPIED_PROPERTIES = [
  'fill',
  'stroke',
  'stroke-opacity',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'font-family',
  'font-size'
] as const

/** A copy of the plot with every painted property written out, so it renders alone. */
function standaloneCopy(svg: SVGSVGElement): SVGSVGElement {
  const copy = svg.cloneNode(true)
  if (!(copy instanceof SVGSVGElement)) {
    return svg
  }
  const sources = [svg, ...svg.querySelectorAll('*')]
  const targets = [copy, ...copy.querySelectorAll('*')]
  sources.forEach((source, index) => {
    const target = targets[index]
    if (!target) {
      return
    }
    const style = getComputedStyle(source)
    for (const property of COPIED_PROPERTIES) {
      const value = style.getPropertyValue(property)
      if (value) {
        target.setAttribute(property, value)
      }
    }
  })
  // The transparent hit area that reads the pointer is not part of the picture.
  copy
    .querySelectorAll('rect[fill="transparent"], rect[fill="rgba(0, 0, 0, 0)"]')
    .forEach((rect) => rect.remove())
  return copy
}

function textElement(
  text: string,
  x: number,
  y: number,
  fill: string,
  fontFamily: string,
  size: number,
  weight = '400'
): SVGTextElement {
  const element = document.createElementNS(SVG_NS, 'text')
  element.setAttribute('x', String(x))
  element.setAttribute('y', String(y))
  element.setAttribute('fill', fill)
  element.setAttribute('font-family', fontFamily)
  element.setAttribute('font-size', String(size))
  element.setAttribute('font-weight', weight)
  element.textContent = text
  return element
}

/** Where each legend entry goes: left to right, wrapping to a new row at the image's edge. */
export function legendLayout(
  names: readonly string[],
  width: number
): { x: number; row: number }[] {
  const swatch = 22
  const gap = 18
  const charWidth = 6.4
  let x = PADDING
  let row = 0
  return names.map((name) => {
    const entryWidth = swatch + name.length * charWidth
    if (x > PADDING && x + entryWidth > width - PADDING) {
      x = PADDING
      row += 1
    }
    const placed = { x, row }
    x += entryWidth + gap
    return placed
  })
}

/** The chart as PNG bytes at 2x, titled and with a legend when there is more than one line. */
export async function chartPng(
  plot: SVGSVGElement,
  options: { title: string; legend: readonly ChartImageLegendEntry[] }
): Promise<Blob> {
  const width = Math.round(plot.getBoundingClientRect().width) || Number(plot.getAttribute('width'))
  const plotHeight =
    Math.round(plot.getBoundingClientRect().height) || Number(plot.getAttribute('height'))
  const background = resolveColor('var(--background)', 'backgroundColor')
  const foreground = resolveColor('var(--foreground)')
  const muted = resolveColor('var(--muted-foreground)')
  const fontFamily = getComputedStyle(plot).fontFamily || 'sans-serif'
  const legend = options.legend.length > 1 ? options.legend : []
  const layout = legendLayout(
    legend.map((entry) => entry.name),
    width
  )
  const legendRows = (layout.at(-1)?.row ?? -1) + 1
  const header = PADDING + TITLE_HEIGHT + legendRows * LEGEND_ROW
  const height = header + plotHeight

  const root = document.createElementNS(SVG_NS, 'svg')
  // Why no xmlns attribute: the serializer writes the namespace itself, and a second one is invalid XML.
  root.setAttribute('width', String(width))
  root.setAttribute('height', String(height))
  root.setAttribute('viewBox', `0 0 ${width} ${height}`)
  const paper = document.createElementNS(SVG_NS, 'rect')
  paper.setAttribute('width', String(width))
  paper.setAttribute('height', String(height))
  paper.setAttribute('fill', background)
  root.append(paper)
  root.append(textElement(options.title, PADDING, PADDING + 10, foreground, fontFamily, 13, '500'))
  legend.forEach((entry, index) => {
    const place = layout[index]
    const y = PADDING + TITLE_HEIGHT + place.row * LEGEND_ROW + 4
    const line = document.createElementNS(SVG_NS, 'line')
    line.setAttribute('x1', String(place.x))
    line.setAttribute('x2', String(place.x + 16))
    line.setAttribute('y1', String(y))
    line.setAttribute('y2', String(y))
    line.setAttribute('stroke', resolveColor(entry.color))
    line.setAttribute('stroke-width', '2')
    if (entry.dash) {
      line.setAttribute('stroke-dasharray', entry.dash)
    }
    root.append(line)
    root.append(textElement(entry.name, place.x + 22, y + 3.5, muted, fontFamily, 11))
  })
  const body = document.createElementNS(SVG_NS, 'g')
  body.setAttribute('transform', `translate(0 ${header})`)
  body.append(standaloneCopy(plot))
  root.append(body)

  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml;charset=utf-8' })
  )
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width * SCALE
    canvas.height = height * SCALE
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error(translate('research.chart.noCanvas', "Couldn't draw the chart image."))
    }
    context.scale(SCALE, SCALE)
    context.drawImage(image, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (png) =>
          png
            ? resolve(png)
            : reject(
                new Error(translate('research.chart.noPng', "Couldn't make the chart image."))
              ),
        'image/png'
      )
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
