// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canShareImageFiles, shareHostImage, sharedImageFileName } from './phone-share-image'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('sharedImageFileName', () => {
  it('names the file after the picture and gives it the extension its type needs', () => {
    expect(sharedImageFileName('figs/overview.png', 'image/png')).toBe('overview.png')
    expect(sharedImageFileName('figs/overview', 'image/jpeg')).toBe('overview.jpg')
    expect(sharedImageFileName('', 'image/png')).toBe('image.png')
    expect(sharedImageFileName('a/b', 'application/octet-stream')).toBe('b')
  })
})

describe('canShareImageFiles', () => {
  it('needs the share sheet and its support for files', () => {
    vi.stubGlobal('navigator', {})
    expect(canShareImageFiles()).toBe(false)
    vi.stubGlobal('navigator', { share: vi.fn(), canShare: () => false })
    expect(canShareImageFiles()).toBe(false)
    vi.stubGlobal('navigator', { share: vi.fn(), canShare: () => true })
    expect(canShareImageFiles()).toBe(true)
  })
})

describe('shareHostImage', () => {
  function stubShare(share: (data: ShareData) => Promise<void>): void {
    vi.stubGlobal('navigator', { share, canShare: () => true })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Blob(['png'], { type: 'image/png' })))
    )
  }

  it('shares the picture as a named file', async () => {
    const share = vi.fn(async (_data: ShareData) => undefined)
    stubShare(share)
    expect(await shareHostImage('blob:abc', 'figs/overview.png')).toBe('shared')
    const data = share.mock.calls[0][0]
    expect(data.files?.[0].name).toBe('overview.png')
    expect(data.files?.[0].type).toBe('image/png')
  })

  it('does not call it a failure when the person closes the sheet', async () => {
    stubShare(async () => {
      throw new DOMException('closed', 'AbortError')
    })
    expect(await shareHostImage('blob:abc', 'a.png')).toBe('cancelled')
  })

  it('reports a real failure', async () => {
    stubShare(async () => {
      throw new Error('boom')
    })
    expect(await shareHostImage('blob:abc', 'a.png')).toBe('failed')
  })
})
