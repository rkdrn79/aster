// @vitest-environment happy-dom

import { act, cleanup, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ResearchPanelHostContext, type ResearchPanelHost } from './research-panel-host'
import { usePanelFigureList } from './ResearchFiguresHeaderActions'

function host(target: string | null, revision = 0): ResearchPanelHost {
  return { panelId: 'p1', kind: 'figures', target, revision, visible: true, toolbar: null }
}

function inPanel(value: ResearchPanelHost | null) {
  return ({ children }: { children: ReactNode }) =>
    createElement(ResearchPanelHostContext.Provider, { value }, children)
}

beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe('usePanelFigureList', () => {
  it('opens a hub panel on the list alone, then folds it when a figure is picked', () => {
    const { result } = renderHook(() => usePanelFigureList(true), { wrapper: inPanel(host(null)) })
    expect(result.current.browsing).toBe(true)
    act(() => result.current.toggle())
    expect(result.current.open).toBe(true)
    act(() => result.current.finishBrowsing())
    expect(result.current.browsing).toBe(false)
    expect(result.current.open).toBe(false)
  })

  it('still lets the person open the list beside the canvas afterwards', () => {
    const { result } = renderHook(() => usePanelFigureList(true), { wrapper: inPanel(host(null)) })
    act(() => result.current.finishBrowsing())
    act(() => result.current.toggle())
    expect(result.current.open).toBe(true)
    expect(result.current.browsing).toBe(false)
  })

  it('skips the list when a link names a figure, and when one arrives later', () => {
    const named = renderHook(() => usePanelFigureList(true), { wrapper: inPanel(host('encoder')) })
    expect(named.result.current.browsing).toBe(false)
    cleanup()
    let current = host(null)
    const later = renderHook(() => usePanelFigureList(true), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(ResearchPanelHostContext.Provider, { value: current }, children)
    })
    expect(later.result.current.browsing).toBe(true)
    current = host('decoder', 1)
    later.rerender()
    expect(later.result.current.browsing).toBe(false)
  })

  it('has nothing to browse before the project has figures, or outside a hub panel', () => {
    const empty = renderHook(() => usePanelFigureList(false), { wrapper: inPanel(host(null)) })
    expect(empty.result.current.browsing).toBe(false)
    cleanup()
    const page = renderHook(() => usePanelFigureList(true), { wrapper: inPanel(null) })
    expect(page.result.current.browsing).toBe(false)
  })
})
