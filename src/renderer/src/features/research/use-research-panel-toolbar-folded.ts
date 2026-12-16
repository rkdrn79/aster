import { useLayoutEffect, useRef, useState } from 'react'
import { useResearchPanelHost } from './research-panel-host'

/**
 * What the dock leaves for a panel's controls in its tab bar: the bar's width less the tab strip's
 * floor and the Focus and "⋯" buttons. The same 8.5rem as the slot's `max-w-[calc(100%-8.5rem)]`
 * in ResearchPanelDock.
 */
const TOOLBAR_RESERVE_REM = 8.5

function reservePx(): number {
  const root = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  return TOOLBAR_RESERVE_REM * (Number.isFinite(root) && root > 0 ? root : 16)
}

/**
 * Watches one toolbar slot and its bar: `check` runs when either, or any group of controls in the
 * slot, changes size or the slot gains or loses a group. Returns what stops the watching.
 */
function watchToolbar(toolbar: HTMLElement, bar: HTMLElement, check: () => void): () => void {
  const sizes = new ResizeObserver(check)
  const watching = new Set<Element>()
  const watch = (): void => {
    for (const child of toolbar.children) {
      if (!watching.has(child)) {
        watching.add(child)
        sizes.observe(child)
      }
    }
  }
  sizes.observe(bar)
  watch()
  // Why: a panel's controls come and go as its state changes, and each group's size is what moves.
  const groups = new MutationObserver(() => {
    watch()
    check()
  })
  groups.observe(toolbar, { childList: true })
  return () => {
    sizes.disconnect()
    groups.disconnect()
  }
}

/**
 * Whether this panel's controls do not fit in the dock tab bar beside its tabs, so the page should
 * fold its secondary ones into one compact control and the "⋯" menu instead of letting them clip.
 * It folds the moment the controls overflow, and unfolds once the bar has the room they asked for
 * (measured when it folded), so a column dragged back and forth does not flicker between the two.
 * Always false outside a hub panel, and where nothing is laid out.
 */
export function useResearchPanelToolbarFolded(): boolean {
  const toolbar = useResearchPanelHost()?.toolbar ?? null
  const [folded, setFolded] = useState(false)
  const current = useRef(false)
  // How wide the full controls were when they last overflowed.
  const wanted = useRef(0)
  useLayoutEffect(() => {
    const bar = toolbar?.parentElement ?? null
    const fold = (next: boolean): void => {
      current.current = next
      setFolded(next)
    }
    if (!toolbar || !bar || typeof ResizeObserver === 'undefined') {
      fold(false)
      return undefined
    }
    const check = (): void => {
      if (!current.current) {
        if (toolbar.scrollWidth > toolbar.clientWidth + 1) {
          wanted.current = toolbar.scrollWidth
          fold(true)
        }
      } else if (bar.clientWidth - reservePx() >= wanted.current) {
        fold(false)
      }
    }
    check()
    return watchToolbar(toolbar, bar, check)
  }, [toolbar])
  return folded
}
