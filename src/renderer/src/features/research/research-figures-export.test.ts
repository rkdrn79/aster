// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted((): string[] => [])

vi.mock('@excalidraw/excalidraw', () => ({
  FONT_FAMILY: {},
  serializeAsJSON: () => '{}',
  exportToSvg: async () => {
    calls.push('svg')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('width', '972')
    svg.setAttribute('height', '360')
    return svg
  }
}))
vi.mock('./research-figure-crops', () => ({
  cropPhotosForExport: async (elements: unknown, files: unknown) => ({ elements, files })
}))
vi.mock('./research-figure-paper-fonts', () => ({
  embedPaperFonts: async () => undefined,
  registerPaperFonts: () => undefined
}))
vi.mock('./research-figure-cowork-store', () => ({ noteFigurePreview: vi.fn() }))
vi.mock('./research-figure-preview', () => ({
  renderFigurePreview: vi.fn(async () => {
    calls.push('preview-render')
    return { png: new Uint8Array(), widthPx: 1458, heightPx: 540 }
  }),
  writeFigurePreview: vi.fn(async () => {
    calls.push('preview-write')
    return { sceneSha256: 'x' }
  })
}))
vi.mock('./research-project-files', () => ({
  projectAbsolutePath: (_owner: unknown, path: string) => `/p/${path}`,
  writeProjectBinary: vi.fn(async (_owner: unknown, path: string) => {
    calls.push(`write ${path}`)
  }),
  writeProjectLargeText: vi.fn(async (_owner: unknown, path: string) => {
    calls.push(`write ${path}`)
  })
}))

import { newFigureScene } from '../../../../research-harness/research-figures-model.mjs'
import { FigureRenderError } from './research-figure-preview-check'
import { renderFigurePreview } from './research-figure-preview'
import { writeFigureExports, type FigureExportSource } from './research-figures-export'

const target = {
  owner: { hostId: 'ssh:alpha', workspaceId: 'w1', workspacePath: '/p' },
  folder: '.aster/figures',
  slug: 'motivation'
}
const renderExports = vi.fn(async () => {
  calls.push('print')
  return { svg: '<svg/>', pdf: btoa('%PDF') }
})

function page() {
  return newFigureScene({ widthIn: 6.75, heightIn: 2.5 }).elements
}
function box() {
  return { id: 'box', type: 'rectangle', x: 10, y: 10, width: 80, height: 40, isDeleted: false }
}
function sceneText(drawn: boolean): string {
  const scene = newFigureScene({ widthIn: 6.75, heightIn: 2.5 })
  if (drawn) {
    scene.elements.push(box())
  }
  return JSON.stringify(scene)
}
/** An export source whose scene elements are whatever `read` answers at each look. */
function source(read: () => unknown[]): FigureExportSource {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a stand-in canvas; the export reads only elements, files and app state from it.
  return {
    getSceneElements: read,
    getFiles: () => ({}),
    getAppState: () => ({})
  } as unknown as FigureExportSource
}

beforeEach(() => {
  calls.length = 0
  renderExports.mockClear()
  Reflect.set(window, 'api', { researchFigures: { renderExports } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.mocked(renderFigurePreview).mockClear()
})

describe('writing a figure’s exports', () => {
  it('writes the drawing, then the files, then the preview that stands for it', async () => {
    await writeFigureExports(
      source(() => [...page(), box()]),
      target,
      sceneText(true),
      'background'
    )
    expect(calls).toEqual([
      'svg',
      'print',
      'preview-render',
      'write .aster/figures/motivation.svg',
      'write .aster/figures/motivation.pdf',
      'preview-write'
    ])
  })

  it('writes nothing when the exporter has nothing to draw but the file holds elements', async () => {
    // What the open editor handed out for motivation: a canvas that had not loaded the scene yet.
    await expect(
      writeFigureExports(
        source(() => page()),
        target,
        sceneText(true),
        'background'
      )
    ).rejects.toMatchObject({
      kind: 'blank',
      message: expect.stringMatching(/nothing to draw although the file holds 1 drawn element/)
    })
    expect(calls).toEqual([])
    expect(renderExports).not.toHaveBeenCalled()
  })

  it('lets an editor’s canvas finish loading a big scene before it exports it', async () => {
    vi.useFakeTimers()
    let looks = 0
    const done = writeFigureExports(
      source(() => (looks++ < 3 ? page() : [...page(), box()])),
      target,
      sceneText(true),
      'editor'
    )
    await vi.advanceTimersByTimeAsync(2000)
    await done
    expect(looks).toBeGreaterThan(3)
    expect(calls).toContain('write .aster/figures/motivation.pdf')
  })

  it('gives up on a canvas that never loads, instead of writing a blank', async () => {
    vi.useFakeTimers()
    const done = writeFigureExports(
      source(() => page()),
      target,
      sceneText(true),
      'editor'
    )
    const failure = expect(done).rejects.toBeInstanceOf(FigureRenderError)
    await vi.advanceTimersByTimeAsync(10_000)
    await failure
    expect(calls).toEqual([])
  })

  it('writes no export when the page came out blank, so the old ones stay', async () => {
    vi.mocked(renderFigurePreview).mockRejectedValueOnce(
      new FigureRenderError('blank', 'Aster drew nothing usable: the page came out blank', false)
    )
    await expect(
      writeFigureExports(
        source(() => [...page(), box()]),
        target,
        sceneText(true),
        'background'
      )
    ).rejects.toThrow(/page came out blank/)
    expect(calls.filter((call) => call.startsWith('write') || call === 'preview-write')).toEqual([])
  })

  it('exports a figure that holds nothing yet: that page is blank because it is empty', async () => {
    await writeFigureExports(
      source(() => page()),
      target,
      sceneText(false),
      'background'
    )
    expect(calls).toContain('preview-write')
  })

  it('stops writing once the render timed out', async () => {
    const controller = new AbortController()
    const done = writeFigureExports(
      source(() => [...page(), box()]),
      target,
      sceneText(true),
      'background',
      { signal: controller.signal }
    )
    controller.abort(new Error('timed out'))
    await expect(done).rejects.toThrow('timed out')
    expect(calls).not.toContain('write .aster/figures/motivation.pdf')
  })
})
