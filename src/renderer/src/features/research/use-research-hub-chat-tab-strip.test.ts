// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  measureResearchHubTabStrip,
  RESEARCH_HUB_TAB_STRIP_COMPACT_BELOW_PX,
  researchHubTabStripMask
} from './use-research-hub-chat-tab-strip'

/** A strip 400px wide at x=100 holding 160px tabs with 4px gaps, scrolled by `scrollLeft`. */
function strip(tabCount: number, scrollLeft: number): HTMLElement {
  const scroller = document.createElement('div')
  const width = 400
  const scrollWidth = tabCount * 164 - 4
  Object.defineProperties(scroller, {
    clientWidth: { value: width },
    scrollWidth: { value: scrollWidth },
    scrollLeft: { value: scrollLeft }
  })
  scroller.getBoundingClientRect = () => new DOMRect(100, 0, width, 28)
  for (let index = 0; index < tabCount; index += 1) {
    const tab = document.createElement('div')
    tab.setAttribute('data-research-hub-chat-tab', `s${index}`)
    const left = 100 + index * 164 - scrollLeft
    tab.getBoundingClientRect = () => new DOMRect(left, 0, 160, 28)
    scroller.append(tab)
  }
  return scroller
}

describe('the strip layout', () => {
  it('counts the tabs not fully in view and fades the edges with more beyond them', () => {
    expect(measureResearchHubTabStrip(800, strip(2, 0))).toEqual({
      compact: false,
      fadeStart: false,
      fadeEnd: false,
      hidden: 0
    })
    expect(measureResearchHubTabStrip(800, strip(8, 0))).toEqual({
      compact: false,
      fadeStart: false,
      fadeEnd: true,
      hidden: 6
    })
    expect(measureResearchHubTabStrip(800, strip(8, 300))).toMatchObject({
      fadeStart: true,
      fadeEnd: true
    })
  })

  it('goes compact when the header has no room for a strip', () => {
    expect(
      measureResearchHubTabStrip(RESEARCH_HUB_TAB_STRIP_COMPACT_BELOW_PX - 1, strip(3, 0))
    ).toEqual({ compact: true, fadeStart: false, fadeEnd: false, hidden: 0 })
    expect(measureResearchHubTabStrip(0, strip(3, 0)).compact).toBe(false)
  })

  it('fades only the edges that have tabs beyond them', () => {
    const base = { compact: false, hidden: 0 }
    expect(researchHubTabStripMask({ ...base, fadeStart: false, fadeEnd: false })).toBeUndefined()
    expect(researchHubTabStripMask({ ...base, fadeStart: false, fadeEnd: true })).toBe(
      'linear-gradient(to right, black, black 24px, black calc(100% - 24px), transparent)'
    )
    expect(researchHubTabStripMask({ ...base, fadeStart: true, fadeEnd: false })).toMatch(
      /^linear-gradient\(to right, transparent,.*black\)$/
    )
  })
})
