// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { researchHubKeyFocus } from './use-research-hub-chat-tab-keys'
import { useResearchHubFocusOwner } from './use-research-hub-focus-owner'

function Page({ enabled = true }: { enabled?: boolean }): React.JSX.Element {
  const hubRef = useRef<HTMLElement>(null)
  useResearchHubFocusOwner(hubRef, enabled)
  return (
    <div>
      {/* The Workbench hidden behind the hub: its terminal holds the focus. */}
      <textarea data-testid="hidden-terminal" />
      {/* The split row's main column: wraps the hub, and a click on empty space focuses it. */}
      <div data-research-split-column="main" tabIndex={-1} data-testid="split">
        <section ref={hubRef} data-research-hub="" data-testid="hub">
          <div data-testid="chat-empty">chat</div>
          <input data-testid="composer" />
          <div data-research-panel-dock="">
            <div data-research-panel-column="col-1" data-testid="column">
              <div data-testid="panel-empty">empty area</div>
              <button data-testid="panel-button">Run</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

/** A click: the pointer event, then what the browser does with it, focusing the nearest focusable parent. */
function pointerDown(element: Element, button = 0): void {
  element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button }))
  const focusable = element.closest<HTMLElement>('button, input, textarea, [tabindex]')
  if (button === 0) {
    focusable?.focus()
  }
}

async function frame(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(() => callback(0), 0)
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useResearchHubFocusOwner', () => {
  it('moves the focus from the hidden Workbench into the panel after a click on its empty area', async () => {
    const view = render(<Page />)
    const terminal = view.getByTestId('hidden-terminal')
    terminal.focus()
    expect(researchHubKeyFocus(document.activeElement)).toBe('elsewhere')

    pointerDown(view.getByTestId('panel-empty'))
    // What the browser did: focused the split column around the hub.
    expect(document.activeElement).toBe(view.getByTestId('split'))
    await frame()

    expect(document.activeElement).toBe(view.getByTestId('column'))
    // ⌘W reads this as a panel: it closes the panel's tab, and the Workbench ignores it.
    expect(researchHubKeyFocus(document.activeElement)).toBe('panel')
  })

  it('puts the focus on the hub when the click is on the chat area, so ⌘W reads as the chat', async () => {
    const view = render(<Page />)
    view.getByTestId('hidden-terminal').focus()

    pointerDown(view.getByTestId('chat-empty'))
    await frame()

    expect(document.activeElement).toBe(view.getByTestId('hub'))
    expect(researchHubKeyFocus(document.activeElement)).toBe('chat')
  })

  it('takes the keyboard from the chat composer when a panel is clicked', async () => {
    const view = render(<Page />)
    view.getByTestId('composer').focus()

    pointerDown(view.getByTestId('panel-empty'))
    await frame()

    expect(researchHubKeyFocus(document.activeElement)).toBe('panel')
  })

  it('leaves a field or button that took the focus itself alone', async () => {
    const view = render(<Page />)
    const button = view.getByTestId('panel-button')
    button.focus()

    pointerDown(button)
    await frame()

    expect(document.activeElement).toBe(button)
  })

  it('ignores the right button and a hub that is not shown', async () => {
    const view = render(<Page />)
    const terminal = view.getByTestId('hidden-terminal')
    terminal.focus()
    pointerDown(view.getByTestId('panel-empty'), 2)
    await frame()
    expect(document.activeElement).toBe(terminal)

    view.rerender(<Page enabled={false} />)
    pointerDown(view.getByTestId('panel-empty'))
    await frame()
    // Only what the browser did: the split column, not the panel.
    expect(document.activeElement).toBe(view.getByTestId('split'))
  })
})
