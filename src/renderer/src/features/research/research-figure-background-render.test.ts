// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = vi.hoisted(
  (): { scene: string; sidecar: Record<string, unknown> | null; exported: unknown[][] } => ({
    scene: '',
    sidecar: null,
    exported: []
  })
)

vi.mock('./excalidraw-asset-path', () => ({}))
vi.mock('@excalidraw/excalidraw', () => ({
  restore: (data: { elements: unknown[]; files: unknown; appState: unknown }) => data,
  getNonDeletedElements: (elements: unknown[]) => elements
}))
vi.mock('./research-figure-scene-data', () => ({
  figureSceneData: (text: string) => JSON.parse(text)
}))
vi.mock('./research-figure-person-edits', () => ({
  keepFigurePersonEdits: async (_target: unknown, text: string) => ({ text, changed: false })
}))
vi.mock('./research-figure-preview', () => ({
  FIGURE_PREVIEW_PX_PER_UNIT: 1.5,
  readFigurePreviewSidecar: async () => store.sidecar
}))
vi.mock('./research-figures-export', () => ({
  writeFigureExports: async (...args: unknown[]) => {
    store.exported.push(args)
  }
}))
vi.mock('./research-project-files', () => ({
  projectOwnerKey: (owner: { hostId: string; workspaceId: string }) =>
    JSON.stringify([owner.hostId, owner.workspaceId]),
  readProjectText: async () => store.scene
}))
vi.mock('./research-project-images', () => ({
  readProjectLargeText: async () => store.scene
}))

import { newFigureScene } from '../../../../research-harness/research-figures-model.mjs'
import {
  figureEditorOpen,
  noteFigureEditorOpen,
  renderFigureInBackground
} from './research-figure-background-render'
import { sceneSha256 } from './research-figure-document'

const target = {
  owner: { hostId: 'ssh:alpha', workspaceId: 'w1', workspacePath: '/p' },
  folder: '.aster/figures',
  slug: 'motivation'
}

/** A 6.75 × 2.5 in figure with a few boxes: its preview should be 1458 × 540 px. */
function sceneText(): string {
  const scene = newFigureScene({ widthIn: 6.75, heightIn: 2.5 })
  scene.elements.push(
    ...[0, 1, 2].map((index) => ({
      id: `box-${String(index)}`,
      type: 'rectangle',
      x: 20 + index * 100,
      y: 20,
      width: 80,
      height: 40,
      isDeleted: false
    }))
  )
  return JSON.stringify(scene)
}

beforeEach(() => {
  store.scene = sceneText()
  store.sidecar = null
  store.exported = []
})

describe('rendering a figure with no page open', () => {
  it('draws a figure that has no preview yet, and says which version it read', async () => {
    const progress: { sceneSha256?: string } = {}
    const signal = new AbortController().signal
    expect(await renderFigureInBackground(target, { signal, progress })).toBe('rendered')
    expect(store.exported).toHaveLength(1)
    expect(store.exported[0][2]).toBe(store.scene)
    expect(store.exported[0][3]).toBe('background')
    expect(store.exported[0][4]).toEqual({ signal })
    expect(progress.sceneSha256).toBe(await sceneSha256(store.scene))
  })

  it('leaves a preview alone that shows this version at the size of its page', async () => {
    store.sidecar = {
      sceneSha256: await sceneSha256(store.scene),
      widthPx: 1458,
      heightPx: 540
    }
    expect(await renderFigureInBackground(target)).toBe('current')
    expect(store.exported).toHaveLength(0)
  })

  it('draws again a preview with the right hash that is a 49 px blank', async () => {
    // What an older Aster left for motivation: the hash of the file, and a blank square.
    store.sidecar = { sceneSha256: await sceneSha256(store.scene), widthPx: 49, heightPx: 49 }
    expect(await renderFigureInBackground(target)).toBe('rendered')
    expect(store.exported).toHaveLength(1)
  })

  it('draws again a version whose last render failed in a way that may pass', async () => {
    const hash = await sceneSha256(store.scene)
    store.sidecar = {
      sceneSha256: hash,
      widthPx: 1458,
      heightPx: 540,
      failure: { sceneSha256: hash, retryable: true, message: 'timed out' }
    }
    expect(await renderFigureInBackground(target)).toBe('rendered')
  })

  it('does not draw again, unprompted, a version that failed the same way before', async () => {
    const hash = await sceneSha256(store.scene)
    store.sidecar = { failure: { sceneSha256: hash, retryable: false, message: 'blank' } }
    expect(await renderFigureInBackground(target)).toBe('known-failure')
    expect(store.exported).toHaveLength(0)
    // The agent asked again: it is tried once more.
    expect(await renderFigureInBackground(target, { requestId: 'a1b2c3d4' })).toBe('rendered')
  })

  it("draws again the server's draft of this version, for the exact preview and vector PDF", async () => {
    store.sidecar = {
      sceneSha256: await sceneSha256(store.scene),
      widthPx: 1458,
      heightPx: 540,
      renderer: 'host',
      pdf: 'raster-draft'
    }
    expect(await renderFigureInBackground(target)).toBe('rendered')
    expect(store.exported).toHaveLength(1)
  })

  it("does not take the server's failure as its own: this renderer may draw it", async () => {
    const hash = await sceneSha256(store.scene)
    store.sidecar = {
      failure: { sceneSha256: hash, retryable: false, message: 'blank', renderer: 'host' }
    }
    expect(await renderFigureInBackground(target)).toBe('rendered')
  })

  it('skips a half-written file, but tells a harness that waits on it', async () => {
    store.scene = '{"elements": [ {"id": '
    expect(await renderFigureInBackground(target)).toBe('invalid')
    await expect(renderFigureInBackground(target, { requestId: 'a1b2c3d4' })).rejects.toMatchObject(
      {
        kind: 'invalid',
        retryable: false,
        message: expect.stringMatching(/^the file does not open: Not valid JSON/)
      }
    )
    expect(store.exported).toHaveLength(0)
  })

  it('lets an editor that has the figure open go first, then draws it anyway', async () => {
    const release = noteFigureEditorOpen(target)
    expect(figureEditorOpen(target)).toBe(true)
    expect(await renderFigureInBackground(target)).toBe('deferred')
    expect(await renderFigureInBackground(target, { editorGraceOver: true })).toBe('rendered')
    release()
    expect(figureEditorOpen(target)).toBe(false)
  })
})
