import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, raw: unknown) => Promise<unknown>>()
}))
vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/aster-user-data' },
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, raw: unknown) => Promise<unknown>) =>
      handlers.set(channel, handler)
  },
  protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() }
}))
vi.mock('../ipc/runtime-environments/runtime-environment-transport-routing', () => ({
  callRuntimeEnvironment: vi.fn()
}))

import { handleMediaPreviewRequest } from './media-preview-protocol'
import { parseRemoteMediaRequest, registerRemoteMediaIpcHandlers } from './remote-media-ipc'
import type { RemoteMediaTransport } from './remote-media-reader'

const valid = { environmentId: 'env-1', worktree: 'id:wt-1', relativePath: 'runs/a/clip.mp4' }

describe('remote media grant request', () => {
  it.each(['clip.mp4', 'a/b/clip.MOV', 'a b/clip.webm', 'take.mp3', 'dir.with.dots/x.m4v'])(
    'accepts %s',
    (relativePath) => {
      expect(parseRemoteMediaRequest({ ...valid, relativePath })).toMatchObject({ relativePath })
    }
  )

  it.each([
    '../clip.mp4',
    'a/../../clip.mp4',
    'a\\..\\clip.mp4',
    '/etc/clip.mp4',
    '\\\\host\\share\\clip.mp4',
    'C:\\clips\\clip.mp4',
    'c:/clips/clip.mp4',
    'clip.mp4\u0000.txt',
    'notes.txt',
    'shot.png',
    'archive.mp4.zip',
    ''
  ])('refuses the path %j', (relativePath) => {
    expect(parseRemoteMediaRequest({ ...valid, relativePath })).toBeNull()
  })

  it('refuses extra or mistyped fields', () => {
    expect(parseRemoteMediaRequest({ ...valid, filePath: '/etc/passwd' })).toBeNull()
    expect(parseRemoteMediaRequest({ ...valid, environmentId: 7 })).toBeNull()
    expect(parseRemoteMediaRequest({ ...valid, expectedEnvironmentPairingRevision: -1 })).toBeNull()
    expect(parseRemoteMediaRequest(null)).toBeNull()
  })
})

describe('media:remoteUrl', () => {
  const emitter = new EventEmitter()
  const event = {
    sender: {
      id: 24861,
      once: (name: string, callback: () => void) => emitter.once(name, callback),
      removeListener: (name: string, callback: () => void) => emitter.removeListener(name, callback)
    }
  }
  const transport = vi.fn<RemoteMediaTransport>(async (_address, method) =>
    method === 'files.stat'
      ? { size: 4, isDirectory: false }
      : { contentBase64: Buffer.from([9, 8, 7, 6]).toString('base64'), bytesRead: 4, eof: true }
  )

  async function granted(
    request: unknown
  ): Promise<{ mediaUrl: string; mimeType: string; size: number }> {
    const result: unknown = await handlers.get('media:remoteUrl')?.(event, request)
    if (typeof result !== 'object' || result === null) {
      throw new Error('Expected a media grant')
    }
    if (
      !('mediaUrl' in result) ||
      typeof result.mediaUrl !== 'string' ||
      !('mimeType' in result) ||
      typeof result.mimeType !== 'string' ||
      !('size' in result) ||
      typeof result.size !== 'number'
    ) {
      throw new Error('Expected a media grant')
    }
    const { mediaUrl, mimeType, size } = result
    return { mediaUrl, mimeType, size }
  }

  beforeEach(() => {
    handlers.clear()
    transport.mockClear()
    registerRemoteMediaIpcHandlers(transport)
  })

  it('hands back a URL that plays the file, after checking it exists', async () => {
    const result = await granted(valid)
    expect(result).toMatchObject({ mimeType: 'video/mp4', size: 4 })
    expect(result.mediaUrl).toMatch(/^orca-media:\/\/file\/[0-9a-f-]{36}\?revision=/)
    expect(result.mediaUrl).not.toContain('clip.mp4')
    expect(transport).toHaveBeenCalledTimes(1)
    const response = await handleMediaPreviewRequest(new Request(result.mediaUrl))
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([9, 8, 7, 6])
    emitter.emit('destroyed')
  })

  it('refuses a bad request before it asks the host anything', async () => {
    await expect(
      handlers.get('media:remoteUrl')?.(event, { ...valid, relativePath: '../clip.mp4' })
    ).rejects.toThrow('inside a workspace')
    expect(transport).not.toHaveBeenCalled()
  })

  it('refuses a file the host cannot stat, without granting it', async () => {
    transport.mockRejectedValueOnce(new Error('ENOENT'))
    await expect(handlers.get('media:remoteUrl')?.(event, valid)).rejects.toThrow('ENOENT')
  })
})
