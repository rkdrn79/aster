import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * Below this the header has no room for a strip (a narrow side or project window): it shows the
 * shown chat alone, with the others in the "more" menu.
 */
export const RESEARCH_HUB_TAB_STRIP_COMPACT_BELOW_PX = 240
const FADE_PX = 24
const EDGE_SLACK_PX = 1

export type ResearchHubTabStripLayout = {
  compact: boolean
  /** Tabs scrolled out at the start or end: the edge fades to say there is more. */
  fadeStart: boolean
  fadeEnd: boolean
  /** Tabs not fully in view; the "N more" menu names every open chat. */
  hidden: number
}

const INITIAL: ResearchHubTabStripLayout = {
  compact: false,
  fadeStart: false,
  fadeEnd: false,
  hidden: 0
}

function sameLayout(left: ResearchHubTabStripLayout, right: ResearchHubTabStripLayout): boolean {
  return (
    left.compact === right.compact &&
    left.fadeStart === right.fadeStart &&
    left.fadeEnd === right.fadeEnd &&
    left.hidden === right.hidden
  )
}

/** Reads what the strip shows from the DOM: widths and scroll position decide it. */
export function measureResearchHubTabStrip(
  rootWidth: number,
  scroller: HTMLElement | null
): ResearchHubTabStripLayout {
  const compact = rootWidth > 0 && rootWidth < RESEARCH_HUB_TAB_STRIP_COMPACT_BELOW_PX
  if (compact || !scroller) {
    return { ...INITIAL, compact }
  }
  const box = scroller.getBoundingClientRect()
  let hidden = 0
  for (const tab of scroller.querySelectorAll('[data-research-hub-chat-tab]')) {
    const rect = tab.getBoundingClientRect()
    if (rect.left < box.left - EDGE_SLACK_PX || rect.right > box.right + EDGE_SLACK_PX) {
      hidden += 1
    }
  }
  return {
    compact,
    fadeStart: scroller.scrollLeft > EDGE_SLACK_PX,
    fadeEnd: scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - EDGE_SLACK_PX,
    hidden
  }
}

/** The fade at a scrolled edge, as a mask so it works on any surface behind the strip. */
export function researchHubTabStripMask(layout: ResearchHubTabStripLayout): string | undefined {
  if (!layout.fadeStart && !layout.fadeEnd) {
    return undefined
  }
  const start = layout.fadeStart ? 'transparent' : 'black'
  const end = layout.fadeEnd ? 'transparent' : 'black'
  return `linear-gradient(to right, ${start}, black ${FADE_PX}px, black calc(100% - ${FADE_PX}px), ${end})`
}

/**
 * The strip's live layout, and the shown tab kept in view. Why by hand, not scrollIntoView: that
 * also scrolls clipped ancestors (the app shell), which would shift the whole window.
 */
export function useResearchHubTabStrip(
  tabKey: string,
  shownId: string | undefined
): {
  rootRef: React.RefObject<HTMLDivElement | null>
  scrollerRef: React.RefObject<HTMLDivElement | null>
  layout: ResearchHubTabStripLayout
} {
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState(INITIAL)
  const sync = useCallback((): void => {
    const next = measureResearchHubTabStrip(rootRef.current?.clientWidth ?? 0, scrollerRef.current)
    setLayout((previous) => (sameLayout(previous, next) ? previous : next))
  }, [])

  // Why a ref: the resize observer outlives renders and must reveal the tab shown now.
  const shownRef = useRef(shownId)
  const reveal = useCallback((): void => {
    const scroller = scrollerRef.current
    const id = shownRef.current
    const tab = id
      ? scroller?.querySelector<HTMLElement>(`[data-research-hub-chat-tab="${CSS.escape(id)}"]`)
      : null
    if (!scroller || !tab) {
      return
    }
    const left = tab.offsetLeft
    const right = left + tab.offsetWidth
    if (left < scroller.scrollLeft) {
      scroller.scrollLeft = Math.max(0, left - FADE_PX)
    } else if (right > scroller.scrollLeft + scroller.clientWidth) {
      scroller.scrollLeft = right - scroller.clientWidth + FADE_PX
    }
  }, [])

  useLayoutEffect(() => {
    shownRef.current = shownId
    reveal()
    sync()
  }, [reveal, shownId, sync, tabKey, layout.compact])

  useEffect(() => {
    const root = rootRef.current
    const scroller = scrollerRef.current
    // Why reveal on resize: a narrower window would otherwise leave the shown tab scrolled out.
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            reveal()
            sync()
          })
    if (root) {
      observer?.observe(root)
    }
    if (scroller) {
      observer?.observe(scroller)
      scroller.addEventListener('scroll', sync, { passive: true })
    }
    return () => {
      observer?.disconnect()
      scroller?.removeEventListener('scroll', sync)
    }
  }, [reveal, sync, layout.compact])

  return { rootRef, scrollerRef, layout }
}
