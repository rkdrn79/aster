import { describe, expect, it } from 'vitest'
import type {
  ListedFigure,
  ListedPlot
} from '../../../../research-harness/research-figures-locations.mjs'
import {
  figureGridColumns,
  figureListLines,
  figureListRows,
  walkFigureList,
  windowsFigureList
} from './research-figure-list-rows'

const files = { svg: true, pdf: true, png: true }
const figure = (slug: string): ListedFigure => ({
  slug,
  ...files,
  folder: 'paper/figures',
  location: 'work'
})
const plot = (slug: string): ListedPlot => ({
  slug,
  ...files,
  script: true,
  manifest: true,
  folder: 'paper/figures'
})

describe('the figure list as rows', () => {
  it('lists figures, plots, then read-only files under one heading, then shadowed notes', () => {
    const rows = figureListRows({
      figures: [figure('a'), figure('b')],
      plots: [plot('loss')],
      others: [{ folder: 'paper/figures', name: 'photo.png', kind: 'image' }],
      shadowed: [{ folder: 'figures', slug: 'a' }]
    })
    expect(rows.map((row) => row.kind)).toEqual([
      'figure',
      'figure',
      'plot',
      'others-heading',
      'other',
      'shadowed'
    ])
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length)
    const bare = figureListRows({ figures: [figure('a')], plots: [], others: [], shadowed: [] })
    expect(bare.map((row) => row.kind)).toEqual(['figure'])
  })

  it('packs cards into lines of the grid, with a heading or note on a line of its own', () => {
    const rows = figureListRows({
      figures: ['a', 'b', 'c', 'd', 'e'].map(figure),
      plots: [],
      others: [
        { folder: 'f', name: 'x.png', kind: 'image' },
        { folder: 'f', name: 'y.pdf', kind: 'pdf' }
      ],
      shadowed: [{ folder: 'figures', slug: 'a' }]
    })
    const lines = figureListLines(rows, 2).map((line) => line.map((row) => row.key))
    expect(lines).toEqual([
      ['figure:a', 'figure:b'],
      ['figure:c', 'figure:d'],
      ['figure:e'],
      ['others-heading'],
      ['other:f/x.png', 'other:f/y.pdf'],
      ['shadowed:figures/a']
    ])
    expect(figureListLines(rows, 1)).toHaveLength(rows.length)
  })

  it('counts the grid columns as auto-fill lays out 13rem cards with a 0.5rem gap', () => {
    expect(figureGridColumns(207)).toBe(1)
    expect(figureGridColumns(423)).toBe(1)
    expect(figureGridColumns(424)).toBe(2)
    expect(figureGridColumns(1071)).toBe(4)
    expect(figureGridColumns(1072)).toBe(5)
    expect(figureGridColumns(0)).toBe(1)
  })

  it('windows a list from 50 entries, but not while a search mounts every match', () => {
    expect(windowsFigureList(49, false)).toBe(false)
    expect(windowsFigureList(50, false)).toBe(true)
    expect(windowsFigureList(500, true)).toBe(false)
  })
})

describe('walking the list with arrow keys', () => {
  const column = [0, 130, 260].map((top) => ({ top, left: 0, right: 200 }))
  // Two lines of three cards, then a line with one card under the middle.
  const grid = [
    { top: 0, left: 0, right: 200 },
    { top: 0, left: 220, right: 420 },
    { top: 0, left: 440, right: 640 },
    { top: 150, left: 0, right: 200 },
    { top: 150, left: 220, right: 420 },
    { top: 150, left: 440, right: 640 },
    { top: 300, left: 220, right: 420 }
  ]

  it('steps down and up a single column and stops at its ends', () => {
    expect(walkFigureList(column, 0, 'ArrowDown')).toBe(1)
    expect(walkFigureList(column, 2, 'ArrowUp')).toBe(1)
    expect(walkFigureList(column, 2, 'ArrowDown')).toBeNull()
    expect(walkFigureList(column, 0, 'ArrowUp')).toBeNull()
    expect(walkFigureList(column, 0, 'ArrowLeft')).toBeNull()
    expect(walkFigureList(column, 0, 'Enter')).toBeNull()
  })

  it('goes to the card straight below or above in the grid, and Left/Right in reading order', () => {
    expect(walkFigureList(grid, 1, 'ArrowDown')).toBe(4)
    expect(walkFigureList(grid, 5, 'ArrowDown')).toBe(6)
    expect(walkFigureList(grid, 6, 'ArrowUp')).toBe(4)
    expect(walkFigureList(grid, 2, 'ArrowRight')).toBe(3)
    expect(walkFigureList(grid, 3, 'ArrowLeft')).toBe(2)
    expect(walkFigureList(grid, 6, 'ArrowRight')).toBeNull()
  })
})
