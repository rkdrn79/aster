import { describe, expect, it } from 'vitest'
import { helpLabel, isResetCanvasRow } from './ResearchFigureHelpSection'

describe('isResetCanvasRow', () => {
  it('finds Excalidraw’s ⌘Delete row in English and by its keys in any language', () => {
    expect(isResetCanvasRow('Reset the canvas', [])).toBe(true)
    expect(isResetCanvasRow('캔버스 초기화', ['Cmd', 'Delete'])).toBe(true)
    expect(isResetCanvasRow('キャンバスをリセット', ['Ctrl', 'Delete'])).toBe(true)
  })

  it('leaves the other rows alone', () => {
    expect(isResetCanvasRow('Delete', ['Delete'])).toBe(false)
    expect(isResetCanvasRow('Duplicate', ['Cmd', 'D'])).toBe(false)
    expect(isResetCanvasRow('Send to back', ['Cmd', 'Shift', 'Delete'])).toBe(false)
  })
})

describe('helpLabel', () => {
  it('keeps a registered English label readable and passes an unknown one through', () => {
    expect(helpLabel('Fit the page in view')).toBe('Fit the page in view')
    expect(helpLabel('Text 0.5 pt bigger / smaller')).toBe('Text 0.5 pt bigger / smaller')
    expect(helpLabel('Something new')).toBe('Something new')
  })
})
