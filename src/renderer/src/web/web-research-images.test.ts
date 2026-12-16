// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: rpc }))

import { readHostImage, resetHostImagesForTests } from './web-research-images'

// A 1x1 PNG.
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const preview = { isImage: true, isBinary: true, mimeType: 'image/png', content: PNG }

let counter = 0
const revoked: string[] = []

beforeEach(() => {
  resetHostImagesForTests()
  rpc.mockReset()
  rpc.mockResolvedValue(preview)
  revoked.length = 0
  counter = 0
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: () => `blob:image-${(counter += 1)}`,
    revokeObjectURL: (url: string) => revoked.push(url)
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('readHostImage', () => {
  it('reads a picture once and serves it from memory afterwards', async () => {
    const first = await readHostImage('wt', 'figs/a.png')
    const second = await readHostImage('wt', 'figs/a.png')
    expect(second).toBe(first)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith({ kind: 'local' }, 'files.readPreview', {
      worktree: 'id:wt',
      relativePath: 'figs/a.png'
    })
  })

  it('shares one read between callers that ask while it is in flight', async () => {
    const [a, b] = await Promise.all([
      readHostImage('wt', 'figs/a.png'),
      readHostImage('wt', 'figs/a.png')
    ])
    expect(a).toBe(b)
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('reads again only when the listing says the file changed', async () => {
    const v1 = await readHostImage('wt', 'figs/a.png', { version: '10-1' })
    expect(await readHostImage('wt', 'figs/a.png', { version: '10-1' })).toBe(v1)
    expect(rpc).toHaveBeenCalledTimes(1)
    const v2 = await readHostImage('wt', 'figs/a.png', { version: '12-2' })
    expect(v2).not.toBe(v1)
    expect(rpc).toHaveBeenCalledTimes(2)
    // The replaced picture's URL is freed.
    expect(revoked).toContain(v1)
  })

  it('reads again when asked for a fresh copy', async () => {
    await readHostImage('wt', 'figs/a.png')
    await readHostImage('wt', 'figs/a.png', { fresh: true })
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('keeps the 48 pictures shown last and frees the oldest after a delay', async () => {
    vi.useFakeTimers()
    const first = await readHostImage('wt', 'p0.png')
    for (let index = 1; index <= 48; index += 1) {
      await readHostImage('wt', `p${index}.png`)
    }
    expect(rpc).toHaveBeenCalledTimes(49)
    await readHostImage('wt', 'p1.png')
    expect(rpc).toHaveBeenCalledTimes(49)
    expect(revoked).not.toContain(first)
    await vi.advanceTimersByTimeAsync(31_000)
    expect(revoked).toContain(first)
    await readHostImage('wt', 'p0.png')
    expect(rpc).toHaveBeenCalledTimes(50)
  })

  it('has at most four reads in flight', async () => {
    let inFlight = 0
    let peak = 0
    const releases: (() => void)[] = []
    rpc.mockImplementation(
      () =>
        new Promise((resolve) => {
          inFlight += 1
          peak = Math.max(peak, inFlight)
          releases.push(() => {
            inFlight -= 1
            resolve(preview)
          })
        })
    )
    const all = Promise.all(
      Array.from({ length: 10 }, (_, index) => readHostImage('wt', `q${index}.png`))
    )
    await vi.waitFor(() => expect(releases.length).toBe(4))
    while (releases.length > 0) {
      releases.shift()!()
      await Promise.resolve()
      await Promise.resolve()
    }
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(10))
    while (releases.length > 0) {
      releases.shift()!()
    }
    await vi.waitFor(async () => {
      while (releases.length > 0) {
        releases.shift()!()
      }
      await all
    })
    expect(peak).toBe(4)
  })

  it('refuses a file that is not an image', async () => {
    rpc.mockResolvedValue({
      isImage: false,
      isBinary: true,
      mimeType: 'application/pdf',
      content: ''
    })
    await expect(readHostImage('wt', 'paper.pdf')).rejects.toThrow('not an image')
  })

  it('serves a version it has stored on this phone without reading from the host', async () => {
    const store = new Map<string, Response>()
    const cache = {
      match: async (request: Request) => store.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => void store.set(request.url, response),
      keys: async () => [...store.keys()].map((url) => new Request(url)),
      delete: async (request: Request) => store.delete(request.url)
    }
    vi.stubGlobal('caches', { open: async () => cache })
    await readHostImage('wt', 'figs/a.png', { version: '10-1' })
    await vi.waitFor(() => expect(store.size).toBe(1))
    // A new visit: nothing in memory.
    resetHostImagesForTests()
    const url = await readHostImage('wt', 'figs/a.png', { version: '10-1' })
    expect(url).toMatch(/^blob:/)
    expect(rpc).toHaveBeenCalledTimes(1)
    // A changed file is read again and replaces the stored copy.
    resetHostImagesForTests()
    await readHostImage('wt', 'figs/a.png', { version: '12-2' })
    expect(rpc).toHaveBeenCalledTimes(2)
    await vi.waitFor(() =>
      expect([...store.keys()].some((key) => key.includes('v=12-2'))).toBe(true)
    )
    expect(store.size).toBe(1)
  })
})
