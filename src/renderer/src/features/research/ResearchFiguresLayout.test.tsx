// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ResearchFiguresLayout } from './ResearchFiguresLayout'
import { useFiguresLayout } from './research-figures-layout-mode'

function layoutAt(width: number): void {
  // Why: happy-dom does no layout, so the measured width is the layout's own, whatever the window is.
  vi.stubGlobal('ResizeObserver', undefined)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, width, 0)
  )
  render(
    <ResearchFiguresLayout
      list={<p>list</p>}
      strip={<p>strip</p>}
      center={<p>center</p>}
      side={<p>side</p>}
      pill={<p>pill</p>}
    />
  )
}

beforeEach(() => {
  localStorage.clear()
  useFiguresLayout.setState({ layoutWidth: 1600, listOverride: null, focus: false, sideOpen: true })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('lays out from its own width: a narrow column shows the strip even in a wide window', () => {
  window.innerWidth = 1920
  layoutAt(290)
  expect(screen.getByText('strip')).toBeTruthy()
  expect(screen.queryByText('list')).toBeNull()
  expect(useFiguresLayout.getState().layoutWidth).toBe(290)
})

it('keeps a full list a narrow column cannot hold folded, even when the person chose it', () => {
  useFiguresLayout.setState({ listOverride: 'full' })
  layoutAt(300)
  expect(screen.getByText('strip')).toBeTruthy()
  expect(screen.queryByText('list')).toBeNull()
})

it('shows the full list when the layout has the room', () => {
  window.innerWidth = 800
  layoutAt(1300)
  expect(screen.getByText('list')).toBeTruthy()
  expect(screen.queryByText('strip')).toBeNull()
})
