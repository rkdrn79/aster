// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  TOAST_BOTTOM_OFFSET_VAR,
  hubToastBottomOffset,
  useHubToastClearance
} from './use-hub-toast-clearance'

const WINDOW = { width: 1440, height: 900 }

describe('hubToastBottomOffset', () => {
  it('lifts a toast above a composer that reaches into the toast column', () => {
    // Composer top at 776 of 900: toast bottom must clear 124px plus a gap.
    expect(hubToastBottomOffset(WINDOW, { left: 496, top: 776, right: 1232 })).toBe(132)
  })

  it('leaves toasts alone when the chat column ends before the toast column', () => {
    // 1440 - 24 - 416 = 1000: a composer that ends at 792 (dock open) cannot be covered.
    expect(hubToastBottomOffset(WINDOW, { left: 312, top: 776, right: 792 })).toBeNull()
  })

  it('never goes under the default clearance and follows a composer that grew', () => {
    expect(hubToastBottomOffset(WINDOW, { left: 0, top: 880, right: 1440 })).toBe(40)
    expect(hubToastBottomOffset(WINDOW, { left: 0, top: 700, right: 1440 })).toBe(208)
  })

  it('shrinks the toast column on a narrow window', () => {
    // 600 wide: toast is 568 wide from x=8, so a composer ending at 300 is still covered.
    expect(
      hubToastBottomOffset({ width: 600, height: 800 }, { left: 0, top: 700, right: 300 })
    ).toBe(108)
  })
})

function Hub({ active }: { active: boolean }): React.JSX.Element {
  useHubToastClearance(active)
  return (
    <section data-research-hub="">
      <div data-native-chat-composer="" />
    </section>
  )
}

describe('useHubToastClearance', () => {
  beforeEach(() => {
    window.innerWidth = WINDOW.width
    window.innerHeight = WINDOW.height
    document.documentElement.style.removeProperty(TOAST_BOTTOM_OFFSET_VAR)
  })
  afterEach(cleanup)

  it('publishes the offset for the shared Toaster while the hub shows its composer', () => {
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      return this.hasAttribute('data-native-chat-composer')
        ? new DOMRect(496, 776, 736, 124)
        : new DOMRect(0, 0, 0, 0)
    })
    try {
      const view = render(<Hub active />)
      expect(document.documentElement.style.getPropertyValue(TOAST_BOTTOM_OFFSET_VAR)).toBe('132px')
      act(() => view.unmount())
      expect(document.documentElement.style.getPropertyValue(TOAST_BOTTOM_OFFSET_VAR)).toBe('')
    } finally {
      rect.mockRestore()
    }
  })

  it('does nothing outside the hub', () => {
    render(<Hub active={false} />)
    expect(document.documentElement.style.getPropertyValue(TOAST_BOTTOM_OFFSET_VAR)).toBe('')
  })
})
