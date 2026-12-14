import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { Store } from '../persistence'

const { authorize } = vi.hoisted(() => ({
  authorize: vi.fn(async (filePath: string) => filePath)
}))
vi.mock('electron', () => ({
  protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() }
}))
vi.mock('../ipc/local-file-access-resolution', () => ({
  resolveLocalFileRequestPath: authorize
}))

import {
  grantRemoteMediaPreview,
  handleMediaPreviewRequest,
  readMediaPreview
} from './media-preview-protocol'
import type { RemoteMediaTransport } from './remote-media-reader'

describe('media preview protocol', () => {
  let directory: string
  const emitter = new EventEmitter()
  const event = {
    sender: {
      id: 24859,
      once: vi.fn().mockImplementation((name, callback) => emitter.once(name, callback)),
      removeListener: vi
        .fn()
        .mockImplementation((name, callback) => emitter.removeListener(name, callback))
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked authorization resolver never reads Store members.
  const store = {} as Store

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'orca-video-protocol-'))
    authorize.mockReset().mockImplementation(async (path) => path)
  })
  afterEach(async () => {
    emitter.emit('destroyed')
    await rm(directory, { recursive: true, force: true })
  })

  it.each(['mp4', 'MOV', 'm4v', 'webm', 'MP3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'opus'])(
    'streams %s without returning bytes through IPC',
    async (extension) => {
      const filePath = join(directory, `clip.${extension}`)
      await writeFile(filePath, Uint8Array.from([0, 1, 2, 3, 4, 5]))
      const target = { filePath, access: { kind: 'user-file' } as const }
      const result = readMediaPreview(event, target, store)
      expect(result).toMatchObject({ content: '', isBinary: true })
      expect(result?.mediaUrl).not.toContain(filePath)
      if (!result) {
        throw new Error('Missing preview')
      }
      const response = await handleMediaPreviewRequest(
        new Request(result.mediaUrl, { headers: { range: 'bytes=2-4' } })
      )
      expect(response.status).toBe(206)
      expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([2, 3, 4])
      expect(authorize).toHaveBeenCalledWith(filePath, target.access, store)
    }
  )

  it('rechecks authorization for every seek and revokes URLs with the renderer', async () => {
    const filePath = join(directory, 'clip.mp4')
    await writeFile(filePath, 'video')
    const result = readMediaPreview(event, { filePath }, store)
    if (!result) {
      throw new Error('Missing preview')
    }
    authorize.mockRejectedValueOnce(new Error('Access denied'))
    expect((await handleMediaPreviewRequest(new Request(result.mediaUrl))).status).toBe(404)
    emitter.emit('destroyed')
    expect((await handleMediaPreviewRequest(new Request(result.mediaUrl))).status).toBe(404)
    expect(authorize).toHaveBeenCalledTimes(1)
  })

  it('rejects directories, forged URLs and non-media paths', async () => {
    const result = readMediaPreview(event, { filePath: join(directory, 'folder.mp4') }, store)
    if (!result) {
      throw new Error('Missing preview')
    }
    authorize.mockResolvedValueOnce(directory)
    expect((await handleMediaPreviewRequest(new Request(result.mediaUrl))).status).toBe(404)
    expect((await handleMediaPreviewRequest(new Request('orca-media://file/unknown'))).status).toBe(
      404
    )
    expect(readMediaPreview(event, { filePath: join(directory, 'secret.txt') }, store)).toBeNull()
  })

  it('serves a type the caller vetted, such as a research image, and still rejects unnamed ones', async () => {
    const filePath = join(directory, 'step_10.png')
    await writeFile(filePath, 'png')
    expect(readMediaPreview(event, { filePath }, store)).toBeNull()
    const result = readMediaPreview(event, { filePath }, store, 'image/png')
    if (!result) {
      throw new Error('Missing preview')
    }
    const response = await handleMediaPreviewRequest(new Request(result.mediaUrl))
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(await response.text()).toBe('png')
  })

  it('does not try a local read for an SSH host', async () => {
    const result = readMediaPreview(
      event,
      { filePath: '/remote/clip.mp4', connectionId: 'ssh-owner' },
      store
    )
    if (!result) {
      throw new Error('Missing preview')
    }
    expect((await handleMediaPreviewRequest(new Request(result.mediaUrl))).status).toBe(404)
    expect(authorize).not.toHaveBeenCalled()
  })
})

describe('remote media preview protocol', () => {
  const emitter = new EventEmitter()
  const event = {
    sender: {
      id: 24860,
      once: vi.fn().mockImplementation((name, callback) => emitter.once(name, callback)),
      removeListener: vi
        .fn()
        .mockImplementation((name, callback) => emitter.removeListener(name, callback))
    }
  }
  const address = {
    environmentId: 'env-1',
    worktree: 'id:wt-1',
    relativePath: 'results/clip.mp4',
    expectedEnvironmentPairingRevision: 3
  }
  const bytes = Buffer.from(Array.from({ length: 10 }, (_, index) => index))

  function fakeHost(file: Buffer = bytes): {
    transport: Mock<RemoteMediaTransport>
    calls: () => { method: string; params: Record<string, unknown> }[]
  } {
    const transport = vi.fn<RemoteMediaTransport>(async (_address, method, params) => {
      if (method === 'files.stat') {
        return { size: file.length, isDirectory: false, mtime: 1 }
      }
      const offset = Number(params.offset)
      const slice = file.subarray(offset, offset + Number(params.length))
      return {
        contentBase64: slice.toString('base64'),
        bytesRead: slice.length,
        eof: offset + slice.length >= file.length
      }
    })
    return {
      transport,
      calls: () => transport.mock.calls.map(([, method, params]) => ({ method, params }))
    }
  }

  afterEach(() => {
    emitter.emit('destroyed')
  })

  function grant(transport: RemoteMediaTransport, target = address): string {
    const granted = grantRemoteMediaPreview(event, target, transport)
    if (!granted) {
      throw new Error('Missing grant')
    }
    return granted.mediaUrl
  }

  it('answers a range with 206 and the matching Content-Range through files.readChunk', async () => {
    const host = fakeHost()
    const response = await handleMediaPreviewRequest(
      new Request(grant(host.transport), { headers: { range: 'bytes=2-4' } })
    )
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 2-4/10')
    expect(response.headers.get('content-length')).toBe('3')
    expect(response.headers.get('content-type')).toBe('video/mp4')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([2, 3, 4])
    expect(host.calls().map((call) => call.method)).toEqual(['files.stat', 'files.readChunk'])
    expect(host.calls()[1].params).toMatchObject({
      worktree: 'id:wt-1',
      relativePath: 'results/clip.mp4',
      offset: 2,
      length: 3
    })
    // The host is always called under the pairing the grant was made for.
    expect(host.transport.mock.calls.every(([called]) => called === address)).toBe(true)
  })

  it('serves open-ended and suffix ranges, and the whole file without a Range header', async () => {
    const host = fakeHost()
    const url = grant(host.transport)
    const tail = await handleMediaPreviewRequest(
      new Request(url, { headers: { range: 'bytes=7-' } })
    )
    expect(tail.status).toBe(206)
    expect(tail.headers.get('content-range')).toBe('bytes 7-9/10')
    expect([...new Uint8Array(await tail.arrayBuffer())]).toEqual([7, 8, 9])
    const suffix = await handleMediaPreviewRequest(
      new Request(url, { headers: { range: 'bytes=-2' } })
    )
    expect(suffix.headers.get('content-range')).toBe('bytes 8-9/10')
    const whole = await handleMediaPreviewRequest(new Request(url))
    expect(whole.status).toBe(200)
    expect(whole.headers.get('content-range')).toBeNull()
    expect(whole.headers.get('content-length')).toBe('10')
    expect((await whole.arrayBuffer()).byteLength).toBe(10)
  })

  it.each(['bytes=10-', 'bytes=20-30', 'bytes=5-2', 'bytes=abc', 'items=0-1'])(
    'refuses the out-of-range request %s with 416 and reads no bytes',
    async (range) => {
      const host = fakeHost()
      const response = await handleMediaPreviewRequest(
        new Request(grant(host.transport), { headers: { range } })
      )
      expect(response.status).toBe(416)
      expect(response.headers.get('content-range')).toBe('bytes */10')
      expect(host.calls().map((call) => call.method)).toEqual(['files.stat'])
    }
  )

  it('answers HEAD from the size alone', async () => {
    const host = fakeHost()
    const response = await handleMediaPreviewRequest(
      new Request(grant(host.transport), { method: 'HEAD', headers: { range: 'bytes=0-3' } })
    )
    expect(response.status).toBe(206)
    expect(response.headers.get('content-length')).toBe('4')
    expect(host.calls().map((call) => call.method)).toEqual(['files.stat'])
  })

  it('refuses unknown tokens, other methods and non-media paths', async () => {
    const host = fakeHost()
    const url = grant(host.transport)
    expect((await handleMediaPreviewRequest(new Request('orca-media://file/forged'))).status).toBe(
      404
    )
    expect((await handleMediaPreviewRequest(new Request(url, { method: 'POST' }))).status).toBe(405)
    expect(
      grantRemoteMediaPreview(
        event,
        { ...address, relativePath: 'results/notes.txt' },
        host.transport
      )
    ).toBeNull()
    expect(
      grantRemoteMediaPreview(
        event,
        { ...address, relativePath: 'results/shot.png' },
        host.transport
      )
    ).toBeNull()
    expect(host.transport).not.toHaveBeenCalled()
  })

  it('keeps a token per file and revokes every one with the renderer', async () => {
    const host = fakeHost()
    const url = grant(host.transport)
    const other = grant(host.transport, { ...address, relativePath: 'results/other.webm' })
    expect(new URL(url).pathname).not.toBe(new URL(other).pathname)
    expect(new URL(grant(host.transport)).pathname).toBe(new URL(url).pathname)
    emitter.emit('destroyed')
    expect((await handleMediaPreviewRequest(new Request(url))).status).toBe(404)
    expect((await handleMediaPreviewRequest(new Request(other))).status).toBe(404)
    expect(host.transport).not.toHaveBeenCalled()
  })

  it('stops resolving the oldest grant once a renderer holds too many', async () => {
    const host = fakeHost()
    const first = grant(host.transport, { ...address, relativePath: 'v/0.mp4' })
    for (let index = 1; index <= 512; index += 1) {
      grant(host.transport, { ...address, relativePath: `v/${index}.mp4` })
    }
    expect((await handleMediaPreviewRequest(new Request(first))).status).toBe(404)
    expect(host.transport).not.toHaveBeenCalled()
  })

  it('answers 404 when the host fails, the path is a directory, or the file shrank', async () => {
    const failing = vi.fn<RemoteMediaTransport>(async () => {
      throw new Error('Runtime environment is manually disconnected.')
    })
    expect((await handleMediaPreviewRequest(new Request(grant(failing)))).status).toBe(404)
    emitter.emit('destroyed')
    const directory = vi.fn<RemoteMediaTransport>(async () => ({ size: 0, isDirectory: true }))
    expect((await handleMediaPreviewRequest(new Request(grant(directory)))).status).toBe(404)
    emitter.emit('destroyed')
    // The file is shorter than its stat said: the stream errors rather than padding.
    const shrunk = vi.fn<RemoteMediaTransport>(async (_address, method) =>
      method === 'files.stat'
        ? { size: 10, isDirectory: false }
        : { contentBase64: '', bytesRead: 0, eof: true }
    )
    const response = await handleMediaPreviewRequest(
      new Request(grant(shrunk), { headers: { range: 'bytes=0-9' } })
    )
    expect(response.status).toBe(206)
    await expect(response.arrayBuffer()).rejects.toThrow()
  })

  it('answers 404 for a chunk that disagrees with its own byte count', async () => {
    const lying = vi.fn<RemoteMediaTransport>(async (_address, method) =>
      method === 'files.stat'
        ? { size: 10, isDirectory: false }
        : { contentBase64: Buffer.from([1, 2]).toString('base64'), bytesRead: 5, eof: false }
    )
    const response = await handleMediaPreviewRequest(new Request(grant(lying)))
    await expect(response.arrayBuffer()).rejects.toThrow()
  })

  it('never has more than four host reads in flight across parallel requests', async () => {
    let inFlight = 0
    let peak = 0
    const slow = vi.fn<RemoteMediaTransport>(async (_address, method, params) => {
      inFlight += 1
      peak = Math.max(peak, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 5))
      inFlight -= 1
      return method === 'files.stat'
        ? { size: 10, isDirectory: false }
        : {
            contentBase64: bytes.subarray(Number(params.offset)).toString('base64'),
            bytesRead: 10 - Number(params.offset),
            eof: true
          }
    })
    const url = grant(slow)
    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        handleMediaPreviewRequest(new Request(url, { headers: { range: 'bytes=0-9' } }))
      )
    )
    await Promise.all(responses.map((response) => response.arrayBuffer()))
    expect(responses.every((response) => response.status === 206)).toBe(true)
    expect(peak).toBeLessThanOrEqual(4)
    expect(peak).toBeGreaterThan(1)
  })

  it('answers 503 when one grant already streams to its connection limit', async () => {
    const host = fakeHost(Buffer.alloc(1024 * 1024, 7))
    const url = grant(host.transport)
    const open = await Promise.all(
      Array.from({ length: 8 }, () =>
        handleMediaPreviewRequest(new Request(url, { headers: { range: 'bytes=0-' } }))
      )
    )
    expect(open.every((response) => response.status === 206)).toBe(true)
    expect((await handleMediaPreviewRequest(new Request(url))).status).toBe(503)
    await Promise.all(open.map((response) => response.body?.cancel()))
    expect((await handleMediaPreviewRequest(new Request(url, { method: 'HEAD' }))).status).toBe(200)
  })
})
