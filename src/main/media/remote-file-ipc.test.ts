import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WebContents } from 'electron'

const { paths, showSaveDialog, authorize, sharedCache } = vi.hoisted(() => {
  const cache: { current: unknown } = { current: null }
  return {
    paths: { userData: '', downloads: '' },
    showSaveDialog: vi.fn(),
    authorize: vi.fn(async (filePath: string) => filePath),
    sharedCache: cache
  }
})
vi.mock('electron', () => ({
  app: { getPath: (name: 'userData' | 'downloads') => paths[name] },
  BrowserWindow: { fromWebContents: () => null },
  dialog: { showSaveDialog },
  ipcMain: { handle: vi.fn() },
  protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() }
}))
vi.mock('../ipc/runtime-environments/runtime-environment-transport-routing', () => ({
  callRuntimeEnvironment: vi.fn()
}))
vi.mock('../ipc/local-file-access-resolution', () => ({
  resolveLocalFileRequestPath: authorize
}))
vi.mock('../startup/main-process-state', () => ({ mainProcessState: { store: {} } }))
vi.mock('./remote-file-store', () => ({
  REMOTE_IMAGE_MAX_BYTES: 32 << 20,
  sharedRemoteFileCache: () => sharedCache.current
}))

import {
  grantRemoteImagePreview,
  handleMediaPreviewRequest,
  readGrantedImage
} from './media-preview-protocol'
import { createRemoteFileCache } from './remote-file-cache'
import { parseRemoteImageRequest, saveFileCopy } from './remote-file-ipc'
import { resetRemoteFileReadsForTests } from './remote-file-read'
import type { RemoteMediaTransport } from './remote-media-reader'

const address = { environmentId: 'env-1', worktree: 'id:wt-1', relativePath: 'figs/plot.png' }

function sender(id: number) {
  const emitter = new EventEmitter()
  const webContents = {
    id,
    once: vi.fn().mockImplementation((name, callback) => emitter.once(name, callback)),
    removeListener: vi
      .fn()
      .mockImplementation((name, callback) => emitter.removeListener(name, callback))
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: main reads only the id and lifetime events of a sender here; the mocked window lookup ignores it.
  const event = { sender: webContents as unknown as WebContents }
  return { emitter, event }
}

function hostServing(bytes: Buffer) {
  const calls: string[] = []
  const transport: RemoteMediaTransport = async (_address, method, params) => {
    calls.push(method)
    if (method === 'files.stat') {
      return { size: bytes.length, mtime: 77, isDirectory: false }
    }
    const offset = Number(params.offset)
    const slice = bytes.subarray(offset, offset + Number(params.length))
    return { contentBase64: slice.toString('base64'), bytesRead: slice.length, eof: true }
  }
  return { calls, transport }
}

describe('remote image grants', () => {
  it.each(['a.png', 'b/c.JPG', 'd.jpeg', 'e.gif', 'f.webp'])(
    'grants the raster image %s',
    (path) => {
      expect(
        parseRemoteImageRequest({ ...address, relativePath: path })?.address.relativePath
      ).toBe(path)
    }
  )

  it.each([
    'figure.svg',
    'paper.pdf',
    'clip.mp4',
    'notes.txt',
    '../x.png',
    '/etc/x.png',
    'C:\\x.png',
    'a\u0000.png'
  ])('refuses %j', (path) => {
    expect(parseRemoteImageRequest({ ...address, relativePath: path })).toBeNull()
  })

  it('refuses extra fields and a malformed version', () => {
    expect(parseRemoteImageRequest({ ...address, filePath: '/etc/passwd' })).toBeNull()
    expect(parseRemoteImageRequest({ ...address, version: { size: -1, mtime: 1 } })).toBeNull()
    expect(parseRemoteImageRequest({ ...address, version: { size: 1, mtime: 1 } })).toMatchObject({
      version: { size: 1, mtime: 1 }
    })
  })
})

describe('remote images over orca-media, downloads and copies', () => {
  let directory: string
  beforeEach(async () => {
    resetRemoteFileReadsForTests()
    directory = await mkdtemp(join(tmpdir(), 'aster-remote-file-ipc-'))
    paths.userData = join(directory, 'user-data')
    paths.downloads = join(directory, 'Downloads')
    await mkdir(paths.downloads, { recursive: true })
    sharedCache.current = createRemoteFileCache({
      directory: join(directory, 'cache'),
      maxBytes: 1 << 20,
      maxEntryBytes: 1 << 20
    })
    showSaveDialog.mockReset()
    authorize.mockReset().mockImplementation(async (filePath: string) => filePath)
  })
  afterEach(async () => {
    // Why the wait: a copy is kept just after a read answers, and may still be writing.
    await new Promise((resolve) => setTimeout(resolve, 30))
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
  })

  it('serves a granted image as its vetted type, read once and then from the cache', async () => {
    const picture = Buffer.from('89504e470d0a1a0a-picture-bytes')
    const { calls, transport } = hostServing(picture)
    const { event, emitter } = sender(1)
    const granted = grantRemoteImagePreview(event, address, transport)
    if (!granted) {
      throw new Error('missing grant')
    }
    expect(granted.mimeType).toBe('image/png')
    expect(granted.mediaUrl).not.toContain('plot.png')
    const first = await handleMediaPreviewRequest(new Request(granted.mediaUrl))
    expect(first.status).toBe(200)
    expect(first.headers.get('content-type')).toBe('image/png')
    expect(first.headers.get('x-content-type-options')).toBe('nosniff')
    expect(Buffer.from(await first.arrayBuffer()).equals(picture)).toBe(true)
    // The copy is kept just after the response is built.
    await new Promise((resolve) => setTimeout(resolve, 50))
    calls.length = 0
    const again = await handleMediaPreviewRequest(new Request(granted.mediaUrl))
    expect(Buffer.from(await again.arrayBuffer()).equals(picture)).toBe(true)
    expect(calls).toEqual(['files.stat'])
    emitter.emit('destroyed')
    expect((await handleMediaPreviewRequest(new Request(granted.mediaUrl))).status).toBe(404)
  })

  it('gives an image URL back only to the window it was issued to', async () => {
    const { transport } = hostServing(Buffer.from('picture'))
    const owner = sender(2)
    const stranger = sender(3)
    const granted = grantRemoteImagePreview(owner.event, address, transport)
    if (!granted) {
      throw new Error('missing grant')
    }
    expect(await readGrantedImage(stranger.event, granted.mediaUrl, 1 << 20)).toBeNull()
    expect(await readGrantedImage(owner.event, 'orca-media://file/forged', 1 << 20)).toBeNull()
    const own = await readGrantedImage(owner.event, granted.mediaUrl, 1 << 20)
    expect(own?.bytes.toString()).toBe('picture')
    owner.emitter.emit('destroyed')
    stranger.emitter.emit('destroyed')
  })

  it('downloads a server file to ~/Downloads first, then to the folder last chosen', async () => {
    const { transport } = hostServing(Buffer.from('%PDF-1.7 vector figure'))
    const { event, emitter } = sender(4)
    const firstTarget = join(paths.downloads, 'method-overview.pdf')
    showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: firstTarget })
    const result = await saveFileCopy(
      event,
      {
        source: { kind: 'remote', ...address, relativePath: 'figs/method-overview.pdf' },
        suggestedName: 'method-overview.pdf'
      },
      transport
    )
    expect(result).toEqual({ canceled: false, destinationPath: firstTarget })
    expect(showSaveDialog.mock.calls[0][0]).toEqual({ defaultPath: firstTarget })
    expect(await readFile(firstTarget, 'utf8')).toBe('%PDF-1.7 vector figure')

    const elsewhere = join(directory, 'papers')
    await mkdir(elsewhere)
    showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await saveFileCopy(
      event,
      { source: { kind: 'remote', ...address }, suggestedName: 'plot.png' },
      transport
    )
    showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: join(elsewhere, 'a.png') })
    await saveFileCopy(
      event,
      { source: { kind: 'remote', ...address }, suggestedName: 'a.png' },
      transport
    )
    showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await saveFileCopy(
      event,
      { source: { kind: 'remote', ...address }, suggestedName: 'b.png' },
      transport
    )
    expect(showSaveDialog.mock.calls.at(-1)?.[0]).toEqual({ defaultPath: join(elsewhere, 'b.png') })
    emitter.emit('destroyed')
  })

  it('copies a local project file through the access check, and refuses paths outside a workspace', async () => {
    const { transport } = hostServing(Buffer.alloc(0))
    const { event, emitter } = sender(5)
    const source = join(directory, 'project', 'fig.svg')
    await mkdir(join(directory, 'project'))
    await writeFile(source, '<svg/>')
    const target = join(paths.downloads, 'fig.svg')
    showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: target })
    const access = { kind: 'research-workspace', workspacePath: join(directory, 'project') }
    await saveFileCopy(
      event,
      { source: { kind: 'local', filePath: source, access }, suggestedName: 'fig.svg' },
      transport
    )
    expect(authorize).toHaveBeenCalledWith(source, access, {})
    expect(await readFile(target, 'utf8')).toBe('<svg/>')
    await expect(
      saveFileCopy(
        event,
        { source: { kind: 'remote', ...address, relativePath: '../secret' }, suggestedName: 'x' },
        transport
      )
    ).rejects.toThrow('inside the workspace')
    emitter.emit('destroyed')
  })
})
