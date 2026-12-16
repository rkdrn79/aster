// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ readRuntimeFilePreview: vi.fn() }))
vi.mock('@/runtime/runtime-file-read-client', () => ({
  readRuntimeFilePreview: mocks.readRuntimeFilePreview
}))
vi.mock('@/runtime/runtime-paged-file-read', () => ({
  pinRemoteFileAddress: <T>(address: T): T => address
}))

import { readLocalImagePreview } from './local-image-src-reader'

const remote = {
  target: { kind: 'environment' as const, environmentId: 'gpu-1' },
  worktreeId: 'wt-1',
  worktreePath: '/srv/project'
}
const bytes = { content: 'AA==', isBinary: true, mimeType: 'image/png' }

describe('which way an image reaches the page', () => {
  const remoteImageUrl = vi.fn()
  const readFile = vi.fn()
  beforeEach(() => {
    remoteImageUrl.mockReset().mockResolvedValue({
      mediaUrl: 'orca-media://file/t?revision=1',
      mimeType: 'image/png',
      dimensions: { width: 4, height: 3 }
    })
    readFile.mockReset().mockResolvedValue(bytes)
    mocks.readRuntimeFilePreview.mockReset().mockResolvedValue(bytes)
    Reflect.set(window, 'api', { fs: { readFile }, mediaPreview: { remoteImageUrl } })
  })
  afterEach(() => {
    Reflect.deleteProperty(window, 'api')
  })

  it('takes a paired server picture from main as a URL, never as base64', async () => {
    const preview = await readLocalImagePreview('/srv/project/figs/plot.png', null, remote)
    expect(preview).toMatchObject({ mediaUrl: 'orca-media://file/t?revision=1', content: '' })
    expect(remoteImageUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        environmentId: 'gpu-1',
        worktree: 'id:wt-1',
        relativePath: 'figs/plot.png'
      })
    )
    expect(mocks.readRuntimeFilePreview).not.toHaveBeenCalled()
  })

  it('reads the bytes of an SVG, which no image URL serves', async () => {
    await readLocalImagePreview('/srv/project/figs/plot.svg', null, remote)
    expect(remoteImageUrl).not.toHaveBeenCalled()
    expect(mocks.readRuntimeFilePreview).toHaveBeenCalledOnce()
  })

  it('reads the bytes when main refuses the grant (a server without the route)', async () => {
    remoteImageUrl.mockRejectedValue(new Error('older server'))
    await expect(
      readLocalImagePreview('/srv/project/figs/plot.png', null, remote)
    ).resolves.toEqual(bytes)
  })

  it('reads a picture on this Mac through the local file read', async () => {
    await readLocalImagePreview('/Users/me/p/plot.png', null, {
      ...remote,
      target: { kind: 'local' },
      worktreePath: '/Users/me/p'
    })
    expect(remoteImageUrl).not.toHaveBeenCalled()
    expect(mocks.readRuntimeFilePreview).toHaveBeenCalledOnce()
  })

  it('reads at once, as before, in a window without the route', async () => {
    Reflect.set(window, 'api', { fs: { readFile } })
    const pending = readLocalImagePreview('/srv/project/figs/plot.png', null, remote)
    // No request to refuse first: the byte read starts in the same tick.
    expect(mocks.readRuntimeFilePreview).toHaveBeenCalledOnce()
    await expect(pending).resolves.toEqual(bytes)
  })
})
