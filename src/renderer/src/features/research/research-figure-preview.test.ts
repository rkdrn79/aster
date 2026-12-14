// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = vi.hoisted(() => new Map<string, string | Uint8Array>())
const renders = vi.hoisted((): { intents: unknown[] } => ({ intents: [] }))

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({
    promise: Promise.resolve({
      getPage: async () => ({
        getViewport: ({ scale }: { scale: number }) => ({
          width: 6.75 * scale * 72,
          height: 2.5 * scale * 72
        }),
        render: ({ intent }: { intent?: string }) => {
          renders.intents.push(intent)
          return { promise: Promise.resolve() }
        }
      })
    }),
    destroy: async () => undefined
  })
}))
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.js' }))
vi.mock('@/components/editor/pdf-js-document-options', () => ({
  buildPdfJsDocumentOptions: () => ({})
}))
vi.mock('./research-figure-compare', () => ({
  canvasPng: async () => new Uint8Array([1, 2, 3]),
  writeFigureCompare: async () => null
}))
vi.mock('./research-figure-lint-marks', () => ({ drawLintMarks: vi.fn(), lintMarks: vi.fn() }))
vi.mock('./research-project-files', () => ({
  projectRecordRoot: async () => '.aster',
  listProjectDirectory: async () => [{ name: '.gitignore', isDirectory: false, isSymlink: false }],
  writeProjectBinary: async (_owner: unknown, path: string, bytes: Uint8Array) => {
    files.set(path, bytes)
  },
  writeProjectText: async (_owner: unknown, path: string, text: string) => {
    files.set(path, text)
  }
}))

import { newFigureScene } from '../../../../research-harness/research-figures-model.mjs'
import {
  readFigurePreviewHash,
  readFigurePreviewSidecar,
  renderFigurePreview,
  writeFigureRenderFailure
} from './research-figure-preview'

const owner = { hostId: 'ssh:alpha', workspaceId: 'w1', workspacePath: '/p' }
const target = { folder: '.aster/figures', slug: 'motivation' }
const read = async (_owner: unknown, path: string): Promise<string> => {
  const value = files.get(path)
  if (typeof value !== 'string') {
    throw new Error(`ENOENT ${path}`)
  }
  return value
}

function sceneText(): string {
  const scene = newFigureScene({ widthIn: 6.75, heightIn: 2.5 })
  scene.elements.push({
    id: 'box',
    type: 'rectangle',
    x: 10,
    y: 10,
    width: 80,
    height: 40,
    isDeleted: false
  })
  return JSON.stringify(scene)
}

const realGetContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')

/** A canvas whose pixels are all white, or with some ink. */
function stubCanvas(ink: boolean): void {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ({
      getImageData: (_x: number, y: number, width: number, height: number) => {
        const data = new Uint8ClampedArray(width * height * 4).fill(255)
        if (ink && y === 0) {
          data[0] = 20
        }
        return { data }
      }
    })
  })
}

beforeEach(() => {
  files.clear()
  renders.intents.length = 0
  if (realGetContext) {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', realGetContext)
  }
})

describe('the preview of a figure', () => {
  it('is drawn without animation frames, which a covered window never runs', async () => {
    stubCanvas(true)
    const preview = await renderFigurePreview(new Uint8Array([37]), sceneText())
    // Why print: the default intent waits on requestAnimationFrame and hangs in a hidden window.
    expect(renders.intents).toEqual(['print', 'print'])
    expect([preview.widthPx, preview.heightPx]).toEqual([1458, 540])
  })

  it('is refused when the page came out blank although the file holds elements', async () => {
    stubCanvas(false)
    await expect(renderFigurePreview(new Uint8Array([37]), sceneText())).rejects.toMatchObject({
      kind: 'blank',
      retryable: false,
      message: expect.stringMatching(/blank although the file holds 1 drawn element/)
    })
  })

  it('may be blank when the figure holds nothing yet', async () => {
    stubCanvas(false)
    const empty = JSON.stringify(newFigureScene({ widthIn: 6.75, heightIn: 2.5 }))
    await expect(renderFigurePreview(new Uint8Array([37]), empty)).resolves.toBeTruthy()
  })
})

describe('what a failed render leaves in the sidecar', () => {
  it('keeps the last good preview and adds why the newer version could not be drawn', async () => {
    files.set(
      '.aster/cache/figures/motivation.json',
      JSON.stringify({
        scene: 'x',
        sceneSha256: 'old',
        widthPx: 1458,
        heightPx: 540,
        renderedAt: 't'
      })
    )
    await writeFigureRenderFailure(
      owner,
      target,
      {
        sceneSha256: 'new',
        message: 'the host answered too slowly',
        kind: 'timeout',
        retryable: true,
        requestId: 'a1b2c3d4'
      },
      read
    )
    const sidecar = JSON.parse(String(files.get('.aster/cache/figures/motivation.json')))
    expect(sidecar).toMatchObject({
      sceneSha256: 'old',
      widthPx: 1458,
      failure: {
        sceneSha256: 'new',
        message: 'the host answered too slowly',
        retryable: true,
        requestId: 'a1b2c3d4'
      }
    })
    expect(sidecar.failure.at).toMatch(/^\d{4}-\d\d-\d\dT/)
  })

  it('makes a sidecar of its own when no preview was ever drawn', async () => {
    await writeFigureRenderFailure(
      owner,
      target,
      { sceneSha256: 'new', message: 'blank', kind: 'blank', retryable: false },
      read
    )
    expect(JSON.parse(String(files.get('.aster/cache/figures/motivation.json')))).toMatchObject({
      scene: '.aster/figures/motivation.excalidraw',
      failure: { kind: 'blank' }
    })
  })
})

describe('trusting the preview on disk', () => {
  it('reads nothing from a sidecar that is not there or not JSON', async () => {
    expect(await readFigurePreviewSidecar(owner, 'motivation', read)).toBeNull()
    files.set('.aster/cache/figures/motivation.json', 'not json')
    expect(await readFigurePreviewSidecar(owner, 'motivation', read)).toBeNull()
  })

  it('counts a 49 px blank with the right hash as no preview at all, when told the scene', async () => {
    const scene = JSON.parse(sceneText())
    files.set(
      '.aster/cache/figures/motivation.json',
      JSON.stringify({ sceneSha256: 'abc', widthPx: 49, heightPx: 49 })
    )
    expect(await readFigurePreviewHash(owner, 'motivation', read)).toBe('abc')
    expect(await readFigurePreviewHash(owner, 'motivation', read, scene)).toBeNull()
    files.set(
      '.aster/cache/figures/motivation.json',
      JSON.stringify({ sceneSha256: 'abc', widthPx: 1458, heightPx: 540 })
    )
    expect(await readFigurePreviewHash(owner, 'motivation', read, scene)).toBe('abc')
  })
})
