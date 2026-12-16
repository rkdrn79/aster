// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PhoneScrollBody } from './PhoneListLayout'
import { PhoneRefreshContext } from './phone-pull-refresh'

function touch(
  target: Element,
  type: 'touchstart' | 'touchmove' | 'touchend',
  clientY?: number
): void {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'touches', {
    value: clientY === undefined ? [] : [{ clientY }]
  })
  act(() => {
    target.dispatchEvent(event)
  })
}

function setup(refresh: (() => Promise<void> | void) | null): HTMLElement {
  const { container } = render(
    <PhoneRefreshContext value={refresh}>
      <PhoneScrollBody>
        <p>rows</p>
      </PhoneScrollBody>
    </PhoneRefreshContext>
  )
  return container.querySelector<HTMLElement>('[data-phone-scroll-body]')!
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('pull to refresh', () => {
  it('refreshes when a drag from the top passes the threshold', async () => {
    const refresh = vi.fn(async () => undefined)
    const body = setup(refresh)
    touch(body, 'touchstart', 100)
    touch(body, 'touchmove', 160)
    expect(document.querySelector('[data-phone-pull-refresh="pulling"]')).not.toBeNull()
    touch(body, 'touchmove', 260)
    expect(document.querySelector('[data-phone-pull-refresh="ready"]')).not.toBeNull()
    touch(body, 'touchend')
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[data-phone-pull-refresh="refreshing"]')).not.toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800)
    })
    expect(document.querySelector('[data-phone-pull-refresh]')).toBeNull()
  })

  it('does nothing for a short pull', () => {
    const refresh = vi.fn()
    const body = setup(refresh)
    touch(body, 'touchstart', 100)
    touch(body, 'touchmove', 150)
    touch(body, 'touchend')
    expect(refresh).not.toHaveBeenCalled()
    expect(document.querySelector('[data-phone-pull-refresh]')).toBeNull()
  })

  it('leaves a drag that starts below the top to the scroll', () => {
    const refresh = vi.fn()
    const body = setup(refresh)
    Object.defineProperty(body, 'scrollTop', { value: 120, configurable: true })
    touch(body, 'touchstart', 100)
    touch(body, 'touchmove', 300)
    touch(body, 'touchend')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('is off for a screen that gave no refresh', () => {
    const body = setup(null)
    touch(body, 'touchstart', 100)
    touch(body, 'touchmove', 300)
    expect(document.querySelector('[data-phone-pull-refresh]')).toBeNull()
  })
})
