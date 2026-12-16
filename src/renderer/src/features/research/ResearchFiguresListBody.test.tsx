// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ListedFigure } from '../../../../research-harness/research-figures-locations.mjs'
import { ResearchFiguresListBody } from './ResearchFiguresListBody'
import { figureListRows, type FigureListRow } from './research-figure-list-rows'

const VIEWPORT = { width: 900, height: 600 }
const LINE_HEIGHT = 140
const CARD_STEP = 220

class StillResizeObserver implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

function isScroller(element: Element): boolean {
  return element.classList.contains('overflow-y-auto')
}

/** happy-dom has no layout: a line's top comes from its index, a card's left from its place. */
function syntheticRect(element: Element): DOMRect {
  if (isScroller(element)) {
    return new DOMRect(0, 0, VIEWPORT.width, VIEWPORT.height)
  }
  const line = element.closest('[data-index]')
  const top = line ? Number(line.getAttribute('data-index')) * LINE_HEIGHT : 0
  const card = element.closest('[data-card]')
  const place = card?.parentElement ? [...card.parentElement.children].indexOf(card) : 0
  return new DOMRect(place * CARD_STEP, top, 200, LINE_HEIGHT)
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('ResizeObserver', StillResizeObserver)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return syntheticRect(this)
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return isScroller(this) ? VIEWPORT.height : LINE_HEIGHT
  })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return isScroller(this) ? VIEWPORT.width : 200
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function rows(count: number): FigureListRow[] {
  const figures: ListedFigure[] = Array.from({ length: count }, (_, index) => ({
    slug: `figure-${index}`,
    folder: 'paper/figures',
    location: 'work',
    svg: true,
    pdf: true,
    png: true
  }))
  return figureListRows({ figures, plots: [], others: [], shadowed: [] })
}

function renderRow(row: FigureListRow): React.ReactNode {
  return (
    <div key={row.key} data-card="">
      <button type="button" data-figure-row="" aria-label={row.key}>
        {row.key}
      </button>
    </div>
  )
}

function mounted(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('[data-figure-row]')]
}

function press(container: HTMLElement, from: string, key: string): string | null {
  const start = container.querySelector<HTMLElement>(`[aria-label="${from}"]`)
  if (!start) {
    throw new Error(`${from} is not mounted`)
  }
  act(() => start.focus())
  fireEvent.keyDown(start, { key })
  return document.activeElement?.getAttribute('aria-label') ?? null
}

describe('the windowed figure list', () => {
  it('mounts only a window of a long column, and arrow keys walk it', () => {
    const { container } = render(
      <ResearchFiguresListBody rows={rows(150)} wide={false} windowed renderRow={renderRow} />
    )
    const shown = mounted(container)
    expect(shown.length).toBeGreaterThan(3)
    expect(shown.length).toBeLessThan(40)
    expect(press(container, 'figure:figure-0', 'ArrowDown')).toBe('figure:figure-1')
    expect(press(container, 'figure:figure-2', 'ArrowUp')).toBe('figure:figure-1')
  })

  it('packs the wide grid into lines of cards; Down goes to the card below, Right reads on', () => {
    const { container } = render(
      <ResearchFiguresListBody rows={rows(150)} wide windowed renderRow={renderRow} />
    )
    // 900 px holds four 13rem cards with their gaps.
    const firstLine = container.querySelector('[data-index="0"]')
    expect(firstLine?.querySelectorAll('[data-figure-row]')).toHaveLength(4)
    expect(mounted(container).length).toBeLessThan(150)
    expect(press(container, 'figure:figure-1', 'ArrowDown')).toBe('figure:figure-5')
    expect(press(container, 'figure:figure-3', 'ArrowRight')).toBe('figure:figure-4')
  })

  it('mounts every entry when not windowed, as a search needs', () => {
    const { container } = render(
      <ResearchFiguresListBody rows={rows(150)} wide={false} windowed={false} renderRow={renderRow}>
        <p>after</p>
      </ResearchFiguresListBody>
    )
    expect(mounted(container)).toHaveLength(150)
    expect(container.textContent).toContain('after')
  })
})
