import { describe, expect, it } from 'vitest'
import {
  clampGraphZoom,
  fitGraphZoom,
  graphContentWidth,
  GRAPH_ZOOM_MAX,
  GRAPH_ZOOM_MIN,
  stepGraphZoom,
  wheelGraphZoom
} from './research-graph-zoom'

describe('graph zoom', () => {
  it('keeps the zoom between the smallest and largest and survives a bad number', () => {
    expect(clampGraphZoom(0.01)).toBe(GRAPH_ZOOM_MIN)
    expect(clampGraphZoom(9)).toBe(GRAPH_ZOOM_MAX)
    expect(clampGraphZoom(Number.NaN)).toBe(1)
    expect(clampGraphZoom(0.8333)).toBe(0.83)
  })

  it('steps in and out by a fifth and stops at the ends', () => {
    expect(stepGraphZoom(1, 1)).toBe(1.2)
    expect(stepGraphZoom(1, -1)).toBe(0.83)
    expect(stepGraphZoom(GRAPH_ZOOM_MAX, 1)).toBe(GRAPH_ZOOM_MAX)
    expect(stepGraphZoom(GRAPH_ZOOM_MIN, -1)).toBe(GRAPH_ZOOM_MIN)
  })

  it('zooms in on an upward wheel and out on a downward one', () => {
    expect(wheelGraphZoom(1, -10)).toBeGreaterThan(1)
    expect(wheelGraphZoom(1, 10)).toBeLessThan(1)
    expect(wheelGraphZoom(1, 0)).toBe(1)
  })

  it('fits every layer to the width, never above 100%', () => {
    expect(graphContentWidth(1)).toBe(176 + 32)
    expect(graphContentWidth(3)).toBe(3 * 176 + 2 * 12 + 32)
    expect(fitGraphZoom(2, 2000)).toBe(1)
    const fit = fitGraphZoom(6, 600)
    expect(fit).toBeLessThan(1)
    expect(graphContentWidth(6) * fit).toBeLessThanOrEqual(600)
    expect(fitGraphZoom(40, 300)).toBe(GRAPH_ZOOM_MIN)
    expect(fitGraphZoom(3, 0)).toBe(1)
  })
})
