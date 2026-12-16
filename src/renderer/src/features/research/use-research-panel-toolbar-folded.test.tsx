// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ResearchPanelHostContext, type ResearchPanelHost } from './research-panel-host'
import { useResearchPanelToolbarFolded } from './use-research-panel-toolbar-folded'

// A panel's controls fold when they overflow the dock tab bar's slot, and unfold once the bar has
// the room they asked for; the layout is faked because nothing is laid out here.

const observers: { callback: () => void; targets: Element[] }[] = []

class FakeResizeObserver {
  private readonly entry: { callback: () => void; targets: Element[] }
  constructor(callback: () => void) {
    this.entry = { callback, targets: [] }
    observers.push(this.entry)
  }
  observe(target: Element): void {
    this.entry.targets.push(target)
  }
  disconnect(): void {
    this.entry.targets.length = 0
  }
  unobserve(): void {}
}

function sized(element: Element, sizes: () => { scroll?: number; client: number }): void {
  Object.defineProperty(element, 'scrollWidth', { get: () => sizes().scroll ?? sizes().client })
  Object.defineProperty(element, 'clientWidth', { get: () => sizes().client })
}

function layout(): { host: ResearchPanelHost; room: { bar: number; wants: number } } {
  const bar = document.createElement('div')
  const toolbar = document.createElement('div')
  const group = document.createElement('div')
  toolbar.append(group)
  bar.append(toolbar)
  document.body.append(bar)
  // The dock gives the controls the bar's width less 8.5rem (136 px at the default root size).
  const room = { bar: 400, wants: 250 }
  sized(bar, () => ({ client: room.bar }))
  sized(toolbar, () => ({
    client: Math.min(room.wants, room.bar - 136),
    scroll: room.wants
  }))
  return {
    host: { panelId: 'p1', kind: 'experiment', target: null, revision: 0, visible: true, toolbar },
    room
  }
}

let folded = false
function Probe(): null {
  folded = useResearchPanelToolbarFolded()
  return null
}

function drawIn(host: ResearchPanelHost | null): void {
  render(
    <ResearchPanelHostContext.Provider value={host}>
      <Probe />
    </ResearchPanelHostContext.Provider>
  )
}

function resize(): void {
  act(() => {
    for (const entry of observers) {
      if (entry.targets.length > 0) {
        entry.callback()
      }
    }
  })
}

beforeEach(() => {
  folded = false
  observers.length = 0
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('the panel controls in the dock tab bar', () => {
  it('stay whole when they fit beside the tabs', () => {
    const { host } = layout()
    drawIn(host)
    expect(folded).toBe(false)
  })

  it('fold when they overflow, and unfold only when the bar has the room they asked for', () => {
    const { host, room } = layout()
    drawIn(host)
    room.bar = 300
    resize()
    expect(folded).toBe(true)
    // 400 − 136 = 264 is room for the 250 they asked for, but 380 − 136 = 244 is not.
    room.bar = 380
    resize()
    expect(folded).toBe(true)
    room.bar = 400
    resize()
    expect(folded).toBe(false)
  })

  it('fold when their own content grows past the slot', () => {
    const { host, room } = layout()
    drawIn(host)
    room.wants = 300
    resize()
    expect(folded).toBe(true)
  })

  it('are never folded outside a hub panel', () => {
    drawIn(null)
    expect(folded).toBe(false)
  })
})
