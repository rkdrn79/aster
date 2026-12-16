import { useEffect, type RefObject } from 'react'

/** The element a click inside the hub hands the keyboard to: the panel column, else the hub. */
function focusAnchor(target: Element, hub: HTMLElement): HTMLElement {
  return target.closest<HTMLElement>('[data-research-panel-column]') ?? hub
}

/**
 * Clicking anywhere in the hub puts the keyboard in the hub. An empty stretch of a panel or the
 * chat has nothing to focus, and the Workbench hidden behind the hub keeps the focus it had (a
 * terminal's), so ⌘W and the hub's other keys went to it and did nothing. The click lands focus on
 * the panel's column, or on the hub itself, which the hub's key handlers already read as "panel" and
 * "chat". A target that takes focus itself (a field, a button, the editor) is left alone.
 */
export function useResearchHubFocusOwner(
  hubRef: RefObject<HTMLElement | null>,
  enabled: boolean
): void {
  useEffect(() => {
    const hub = hubRef.current
    if (!enabled || !hub) {
      return
    }
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (event.button !== 0 || !(target instanceof Element)) {
        return
      }
      const anchor = focusAnchor(target, hub)
      // Why a frame later: the browser moves focus after this event, and what it settles on decides.
      requestAnimationFrame(() => {
        const active = document.activeElement
        if (active && anchor.contains(active)) {
          return
        }
        // Why imperative: a container takes focus only with a tabindex, and the dock is not ours.
        if (!anchor.hasAttribute('tabindex')) {
          anchor.tabIndex = -1
          anchor.style.outline = 'none'
        }
        anchor.focus({ preventScroll: true })
      })
    }
    hub.addEventListener('pointerdown', onPointerDown, true)
    return () => hub.removeEventListener('pointerdown', onPointerDown, true)
  }, [hubRef, enabled])
}
