import { describe, expect, it } from 'vitest'
import { PAGE_FRAME_ID } from '../../../../research-harness/research-figures-model.mjs'
import { canvasDragChoice } from './research-figure-canvas-drag'

const base = { slug: 'method-overview', selectedIds: [], altKey: false, sceneVersion: 7 }

describe('dragging out of the open figure', () => {
  it('drags the whole page as a PNG when nothing (or only the page) is selected', () => {
    for (const selectedIds of [[], [PAGE_FRAME_ID]]) {
      const choice = canvasDragChoice({ ...base, selectedIds })
      expect(choice).toMatchObject({
        format: 'png',
        selectionOnly: false,
        fileName: 'method-overview.png'
      })
    }
  })

  it('drags the selection alone, named like its export, and the SVG with Option', () => {
    const selection = { ...base, selectedIds: ['encoder', PAGE_FRAME_ID, 'arrow'] }
    expect(canvasDragChoice(selection)).toMatchObject({
      format: 'png',
      selectionOnly: true,
      fileName: 'method-overview-selection.png'
    })
    expect(canvasDragChoice({ ...selection, altKey: true })).toMatchObject({
      format: 'svg',
      selectionOnly: true,
      fileName: 'method-overview-selection.svg'
    })
    expect(canvasDragChoice({ ...base, altKey: true }).fileName).toBe('method-overview.svg')
  })

  it('needs a fresh file once the drawing, the selection or the format changes, not otherwise', () => {
    const selection = { ...base, selectedIds: ['encoder', 'arrow'] }
    const key = canvasDragChoice(selection).key
    expect(canvasDragChoice({ ...selection, selectedIds: ['arrow', 'encoder'] }).key).toBe(key)
    expect(canvasDragChoice({ ...selection, sceneVersion: 8 }).key).not.toBe(key)
    expect(canvasDragChoice({ ...selection, selectedIds: ['encoder'] }).key).not.toBe(key)
    expect(canvasDragChoice({ ...selection, altKey: true }).key).not.toBe(key)
    expect(canvasDragChoice(base).key).not.toBe(key)
  })
})
