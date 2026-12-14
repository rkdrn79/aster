import { useEffect } from 'react'

/** The CSS variable the shared Toaster reads for its distance from the window's bottom edge. */
export const TOAST_BOTTOM_OFFSET_VAR = '--aster-toast-bottom-offset'

// Why: these mirror components/ui/sonner.tsx, where a toast is 26rem wide, 24px from the right
// edge, and the default bottom offset clears the status bar.
const TOAST_MAX_WIDTH_PX = 416
const TOAST_SIDE_GAP_PX = 24
const TOAST_VIEWPORT_MARGIN_PX = 32
const DEFAULT_BOTTOM_PX = 40
const COMPOSER_GAP_PX = 8

const COMPOSER_SELECTOR = '[data-research-hub] [data-native-chat-composer]'

type Box = { left: number; top: number; right: number }

/**
 * How far above the window's bottom a toast has to sit so it does not cover the hub composer, or
 * null when it already clears it (the chat column ends before the toast column starts).
 */
export function hubToastBottomOffset(
  viewport: { width: number; height: number },
  composer: Box | null
): number | null {
  if (!composer) {
    return null
  }
  const toastWidth = Math.min(TOAST_MAX_WIDTH_PX, viewport.width - TOAST_VIEWPORT_MARGIN_PX)
  const toastLeft = viewport.width - TOAST_SIDE_GAP_PX - toastWidth
  if (composer.right <= toastLeft) {
    return null
  }
  return Math.max(DEFAULT_BOTTOM_PX, Math.ceil(viewport.height - composer.top + COMPOSER_GAP_PX))
}

/**
 * While the hub shows its chat, lifts toasts above the composer so they never cover its send and
 * model controls. The offset follows the composer as it grows and as the window or dock resizes.
 */
export function useHubToastClearance(active: boolean): void {
  useEffect(() => {
    if (!active) {
      return
    }
    const root = document.documentElement
    let observed: Element | null = null
    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => update())

    function update(): void {
      const composer = document.querySelector(COMPOSER_SELECTOR)
      if (composer !== observed) {
        if (observed) {
          resizeObserver?.unobserve(observed)
        }
        observed = composer
        if (composer) {
          resizeObserver?.observe(composer)
        }
      }
      const offset = hubToastBottomOffset(
        { width: window.innerWidth, height: window.innerHeight },
        composer ? composer.getBoundingClientRect() : null
      )
      if (offset === null) {
        root.style.removeProperty(TOAST_BOTTOM_OFFSET_VAR)
      } else {
        root.style.setProperty(TOAST_BOTTOM_OFFSET_VAR, `${offset}px`)
      }
    }

    update()
    // Why: the composer mounts after the chat binds; once it is found, streaming rows below the
    // hub root do not need another measurement.
    const mutations = new MutationObserver(() => {
      if (!observed?.isConnected) {
        update()
      }
    })
    const hub = document.querySelector('[data-research-hub]')
    if (hub) {
      mutations.observe(hub, { childList: true, subtree: true })
    }
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      mutations.disconnect()
      resizeObserver?.disconnect()
      root.style.removeProperty(TOAST_BOTTOM_OFFSET_VAR)
    }
  }, [active])
}
