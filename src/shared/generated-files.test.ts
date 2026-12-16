import { describe, expect, it } from 'vitest'
import { generatedFileKind, isGeneratedFilePath } from './generated-files'

describe('generatedFileKind', () => {
  it.each([
    ['paper/build/main.log', 'paper-build'],
    ['paper/build/sections/intro.aux', 'paper-build'],
    ['papers/ours/paper/build/main.pdf', 'paper-build'],
    ['.aster/cache/figures/fig1.svg', 'figure-export'],
    ['research/cache/figures/fig1.png', 'figure-export'],
    ['.aster/cache/index.json', 'cache'],
    ['.aster/local/trash/20261216/a.txt', 'local-state'],
    ['paper/main.synctex.gz', 'synctex'],
    ['main.synctex(busy).gz', 'synctex']
  ])('names %s as %s', (path, kind) => {
    expect(generatedFileKind(path)).toBe(kind)
  })

  it.each([
    'paper/main.tex',
    'paper/sections/build.tex',
    'src/build/model.py',
    '.aster/project.json',
    '.aster/findings/f1.md',
    'notes/cache/readme.md',
    'docs/synctex.md'
  ])('leaves %s to the person who writes it', (path) => {
    expect(isGeneratedFilePath(path)).toBe(false)
  })

  it('reads Windows separators', () => {
    expect(isGeneratedFilePath('paper\\build\\main.log')).toBe(true)
  })
})
