// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPreviewGridClaim } from './preview-grid-claim'

function dimension(element: HTMLElement, name: string, value: number): void {
  Object.defineProperty(element, name, { configurable: true, value })
}

describe('createPreviewGridClaim', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  it.each([90, 500, 1024, 2000])(
    'waits for a measurable layout and fits %i columns',
    async (cols) => {
      vi.useFakeTimers()
      const fit = vi.fn(async () => ({ cols: 90, rows: 30 }))
      Object.assign(window, { api: { terminalPreview: { fit } } })
      const box = document.createElement('div')
      const container = document.createElement('div')
      const screen = document.createElement('div')
      screen.className = 'xterm-screen'
      box.appendChild(container)
      container.appendChild(screen)
      dimension(box, 'clientWidth', cols * 10)
      dimension(box, 'clientHeight', 480)
      dimension(screen, 'offsetWidth', 0)
      dimension(screen, 'offsetHeight', 0)
      const claim = createPreviewGridClaim({
        ptyId: 'pty-1',
        container,
        getTerminal: () => ({ cols: 80, rows: 24 }) as never
      })

      claim.schedule()
      await vi.advanceTimersByTimeAsync(1_000)
      expect(fit).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)

      dimension(screen, 'offsetWidth', 800)
      dimension(screen, 'offsetHeight', 384)
      claim.schedule()
      await vi.advanceTimersByTimeAsync(200)
      expect(fit).toHaveBeenCalledWith('pty-1', Math.min(cols, 1024), 30)
      claim.dispose()
    }
  )

  it('coalesces a continuous resize burst into one settled fit request', async () => {
    vi.useFakeTimers()
    const fit = vi.fn(async (_ptyId: string, cols: number, rows: number) => ({ cols, rows }))
    Object.assign(window, { api: { terminalPreview: { fit } } })
    const box = document.createElement('div')
    const container = document.createElement('div')
    const screen = document.createElement('div')
    screen.className = 'xterm-screen'
    box.appendChild(container)
    container.appendChild(screen)
    dimension(box, 'clientWidth', 800)
    dimension(box, 'clientHeight', 480)
    dimension(screen, 'offsetWidth', 800)
    dimension(screen, 'offsetHeight', 384)
    const claim = createPreviewGridClaim({
      ptyId: 'pty-1',
      container,
      getTerminal: () => ({ cols: 80, rows: 24 }) as never
    })

    claim.schedule()
    for (let step = 1; step <= 10; step += 1) {
      await vi.advanceTimersByTimeAsync(100)
      dimension(box, 'clientWidth', 800 + step * 20)
      claim.schedule()
    }

    expect(fit).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(fit).toHaveBeenCalledTimes(1)
    expect(fit).toHaveBeenCalledWith('pty-1', 100, 30)
    claim.dispose()
  })

  function measuredClaim(
    fit: (
      ptyId: string,
      cols: number,
      rows: number
    ) => Promise<{ cols: number; rows: number } | null>,
    onSettled?: (applied: boolean) => void
  ): ReturnType<typeof createPreviewGridClaim> {
    Object.assign(window, { api: { terminalPreview: { fit } } })
    const box = document.createElement('div')
    const container = document.createElement('div')
    const screen = document.createElement('div')
    screen.className = 'xterm-screen'
    box.appendChild(container)
    container.appendChild(screen)
    dimension(box, 'clientWidth', 800)
    dimension(box, 'clientHeight', 480)
    dimension(screen, 'offsetWidth', 800)
    dimension(screen, 'offsetHeight', 384)
    return createPreviewGridClaim({
      ptyId: 'pty-1',
      container,
      getTerminal: () => ({ cols: 80, rows: 24 }),
      onSettled
    })
  }

  it('asks again when the claim did not land, so the text does not stay scaled down', async () => {
    vi.useFakeTimers()
    const fit = vi
      .fn<
        (
          ptyId: string,
          cols: number,
          rows: number
        ) => Promise<{ cols: number; rows: number } | null>
      >()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('the host pane was busy'))
      .mockResolvedValue({ cols: 100, rows: 30 })
    const onSettled = vi.fn()
    const claim = measuredClaim(fit, onSettled)

    claim.schedule()
    await vi.advanceTimersByTimeAsync(200)
    expect(fit).toHaveBeenCalledTimes(1)
    expect(onSettled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(400)
    expect(fit).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1_200)
    expect(fit).toHaveBeenCalledTimes(3)
    expect(onSettled).toHaveBeenCalledExactlyOnceWith(true)
    // Landed: no further asking.
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fit).toHaveBeenCalledTimes(3)
    claim.dispose()
  })

  it('gives up after a few failed claims and says so', async () => {
    vi.useFakeTimers()
    const fit = vi.fn(async () => null)
    const onSettled = vi.fn()
    const claim = measuredClaim(fit, onSettled)

    claim.schedule()
    await vi.advanceTimersByTimeAsync(200 + 400 + 1_200 + 3_000)
    expect(fit).toHaveBeenCalledTimes(4)
    expect(onSettled).toHaveBeenCalledExactlyOnceWith(false)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fit).toHaveBeenCalledTimes(4)
    claim.dispose()
  })

  it('does not ask again for a grid a phone or the host took back', async () => {
    vi.useFakeTimers()
    // The host answers with its own grid: the claim was heard, another view owns the size.
    const fit = vi.fn(async () => ({ cols: 60, rows: 20 }))
    const claim = measuredClaim(fit)

    claim.schedule()
    await vi.advanceTimersByTimeAsync(200)
    claim.schedule()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fit).toHaveBeenCalledTimes(1)
    claim.dispose()
  })

  it('claimNow asks again even for the same grid', async () => {
    vi.useFakeTimers()
    const fit = vi.fn(async () => ({ cols: 60, rows: 20 }))
    const claim = measuredClaim(fit)

    claim.schedule()
    await vi.advanceTimersByTimeAsync(200)
    claim.claimNow()
    expect(fit).toHaveBeenCalledTimes(2)
    claim.dispose()
    claim.claimNow()
    expect(fit).toHaveBeenCalledTimes(2)
  })

  it('claims again for a frame that is still scaled after a reconnect, at most three times in a window', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    const fit = vi.fn(async () => ({ cols: 100, rows: 30 }))
    const claim = measuredClaim(fit)

    claim.schedule()
    await vi.advanceTimersByTimeAsync(200)
    expect(fit).toHaveBeenCalledTimes(1)
    for (let reclaim = 1; reclaim <= 4; reclaim += 1) {
      claim.reclaimIfScaled()
      await vi.advanceTimersByTimeAsync(200)
    }
    // The first claim plus three more; the fourth reclaim in the window is refused.
    expect(fit).toHaveBeenCalledTimes(4)
    await vi.advanceTimersByTimeAsync(21_000)
    claim.reclaimIfScaled()
    await vi.advanceTimersByTimeAsync(200)
    expect(fit).toHaveBeenCalledTimes(5)
    claim.dispose()
    claim.reclaimIfScaled()
    await vi.advanceTimersByTimeAsync(200)
    expect(fit).toHaveBeenCalledTimes(5)
  })
})
