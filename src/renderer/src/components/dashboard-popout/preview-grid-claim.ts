import type { Terminal } from '@xterm/xterm'
import { clampTerminalViewport } from '../../../../shared/terminal-viewport'
import { terminalPreviewApiFor } from './terminal-preview-api'

const FIT_REQUEST_DEBOUNCE_MS = 200
// A claim that did not land is asked for again a few times, then left to the scaled fallback.
const FAILED_CLAIM_RETRY_DELAYS_MS = [400, 1_200, 3_000]
// A frame still scaled down after a reconnect claims again, this often per window, so another view
// that keeps taking the size back cannot start a tug-of-war.
const SCALED_RECLAIMS_PER_WINDOW = 3
const SCALED_RECLAIM_WINDOW_MS = 20_000
/**
 * Negotiates the PTY grid for the popout terminal dialog: measures the live
 * terminal's cell size, computes the grid the dialog box can hold, and asks
 * main to claim it (remote-desktop viewer machinery — the main-window pane
 * parks at the claimed grid and reclaims its own geometry once the claim is
 * released). Requests are keyed by target dims and never re-sent for an
 * unchanged target, so a host or phone taking the grid back doesn't start a
 * resize tug-of-war.
 */
export function createPreviewGridClaim(args: {
  ptyId: string
  container: HTMLElement
  getTerminal: () => Pick<Terminal, 'cols' | 'rows'> | null
  /**
   * Once, when the first claim has landed (`true`: the PTY resizes and the preview repaints) or
   * has given up (`false`): the frame is as sharp as it gets.
   */
  onSettled?: (applied: boolean) => void
}): {
  schedule: () => void
  claimNow: () => void
  reclaimIfScaled: () => void
  dispose: () => void
} {
  let lastRequestedFit: string | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  let failedAttempts = 0
  let settled = false
  let scaledReclaims: number[] = []

  const settle = (applied: boolean): void => {
    if (!settled) {
      settled = true
      args.onSettled?.(applied)
    }
  }

  // Why reset the key: a claim that never landed (the host's pane was busy, the server's stream
  // not open yet) must not stay marked as asked for, or the preview would stay scaled down for good.
  const claimFailed = (fitKey: string): void => {
    if (disposed) {
      return
    }
    if (lastRequestedFit === fitKey) {
      lastRequestedFit = null
    }
    const delay = FAILED_CLAIM_RETRY_DELAYS_MS[failedAttempts]
    if (delay === undefined) {
      settle(false)
      return
    }
    failedAttempts += 1
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => {
      timer = null
      request()
    }, delay)
  }

  const request = (force = false): void => {
    const terminal = args.getTerminal()
    if (disposed || !terminal) {
      return
    }
    const screen = args.container.querySelector<HTMLElement>('.xterm-screen')
    const box = args.container.parentElement
    if (!screen || !box) {
      return
    }
    // offsetWidth/Height are layout dims, unaffected by the scale transform.
    const cellWidth = screen.offsetWidth / Math.max(1, terminal.cols)
    const cellHeight = screen.offsetHeight / Math.max(1, terminal.rows)
    if (
      !Number.isFinite(cellWidth) ||
      !Number.isFinite(cellHeight) ||
      cellWidth <= 0 ||
      cellHeight <= 0 ||
      box.clientWidth <= 0 ||
      box.clientHeight <= 0
    ) {
      return
    }
    const { cols, rows } = clampTerminalViewport(
      Math.floor(box.clientWidth / cellWidth),
      Math.floor(box.clientHeight / cellHeight)
    )
    const fitKey = `${cols}x${rows}`
    if (!force && fitKey === lastRequestedFit) {
      return
    }
    lastRequestedFit = fitKey
    // The resize triggers a resync push from the PTY's owner; the reconnect snapshot
    // carries the new grid. A phone that owns the size still answers with its own grid (the
    // claim is not retried: that would start a tug-of-war), and the scaled fallback stays.
    void terminalPreviewApiFor(args.ptyId)
      .fit(args.ptyId, cols, rows)
      .then(
        (applied) => {
          if (applied) {
            failedAttempts = 0
            settle(true)
          } else {
            claimFailed(fitKey)
          }
        },
        () => claimFailed(fitKey)
      )
  }

  const schedule = (): void => {
    if (disposed) {
      return
    }
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => {
      timer = null
      request()
    }, FIT_REQUEST_DEBOUNCE_MS)
  }

  return {
    schedule,
    // Why: the host forgets a viewer's claim when its stream drops, and a reconnect repaints the
    // frame at the grid the terminal had meanwhile, but the box has not changed, so the claim for
    // it is never asked for again. The frame says it is still scaled; ask once more, a bounded
    // number of times.
    reclaimIfScaled: (): void => {
      const now = Date.now()
      scaledReclaims = scaledReclaims.filter((at) => now - at < SCALED_RECLAIM_WINDOW_MS)
      if (disposed || timer || scaledReclaims.length >= SCALED_RECLAIMS_PER_WINDOW) {
        return
      }
      scaledReclaims.push(now)
      lastRequestedFit = null
      failedAttempts = 0
      schedule()
    },
    // The "fit to this panel" button: asks again now, even for a grid already asked for.
    claimNow: (): void => {
      if (disposed) {
        return
      }
      failedAttempts = 0
      request(true)
    },
    dispose: (): void => {
      disposed = true
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
    }
  }
}
