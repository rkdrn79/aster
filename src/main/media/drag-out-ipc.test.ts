import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { paths, authorize, picture } = vi.hoisted(() => ({
  paths: { temp: '' },
  authorize: vi.fn(async (filePath: string) => filePath),
  picture: { empty: false }
}))
const icon = { isEmpty: () => picture.empty, resize: () => icon }
vi.mock('electron', () => ({
  app: {
    getPath: (name: 'temp') => paths[name],
    getFileIcon: vi.fn(async () => icon),
    on: vi.fn()
  },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
  nativeImage: { createFromPath: () => icon }
}))
vi.mock('../ipc/local-file-access-resolution', () => ({
  resolveLocalFileRequestPath: authorize
}))
vi.mock('../startup/main-process-state', () => ({ mainProcessState: { store: {} } }))
vi.mock('./remote-file-store', () => ({ sharedRemoteFileCache: () => null }))

import {
  DRAG_OUT_MAX_BYTES,
  prepareDragBytes,
  prepareDragFile,
  startPreparedDrag
} from './drag-out-ipc'
import type { RemoteMediaTransport } from './remote-media-reader'

const noRemote = vi.fn(() => null)
const transport: RemoteMediaTransport = async () => {
  throw new Error('no server in this test')
}

function sender(id: number) {
  const startDrag = vi.fn()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: main reads only the id and startDrag of a sender here.
  const event = { sender: { id, startDrag } as unknown as Electron.WebContents }
  return { event, startDrag }
}

function startedFile(startDrag: { mock: { calls: unknown[][] } }): { file: string } {
  const [item] = startDrag.mock.calls[0]
  if (!item || typeof item !== 'object' || !('file' in item) || typeof item.file !== 'string') {
    throw new Error('The drag did not name a file.')
  }
  return { file: item.file }
}

let work = ''
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), 'aster-drag-test-'))
  paths.temp = join(work, 'tmp')
  await mkdir(paths.temp, { recursive: true })
  picture.empty = false
  authorize.mockClear()
})
afterEach(async () => {
  await rm(work, { recursive: true, force: true })
})

describe('drag a project file out', () => {
  it('drags a private copy, never the project file, and only for the window that asked', async () => {
    const original = join(work, 'fig.png')
    await writeFile(original, 'png-bytes')
    const owner = sender(7)
    const { token } = await prepareDragFile(
      owner.event,
      { source: { kind: 'local', filePath: original }, suggestedName: 'fig.png' },
      transport,
      noRemote
    )
    expect(startPreparedDrag(sender(8).event, token)).toBe(false)
    expect(startPreparedDrag(owner.event, token)).toBe(true)
    const dragged = startedFile(owner.startDrag)
    expect(dragged.file).not.toBe(original)
    expect(dragged.file.startsWith(join(paths.temp, 'aster-drag-out'))).toBe(true)
    expect(dragged.file.endsWith('fig.png')).toBe(true)
    expect(await readFile(dragged.file, 'utf8')).toBe('png-bytes')
    expect(await readFile(original, 'utf8')).toBe('png-bytes')
  })

  it('refuses a token it did not hand out, and a path the page names', async () => {
    const owner = sender(1)
    expect(startPreparedDrag(owner.event, '/etc/passwd')).toBe(false)
    expect(startPreparedDrag(owner.event, '3f1c9a52-3b1e-4c3b-9d0e-3f6a1c1c1c1c')).toBe(false)
    expect(owner.startDrag).not.toHaveBeenCalled()
  })

  it('uses the file type icon when the file is not a picture', async () => {
    picture.empty = true
    const original = join(work, 'fig.pdf')
    await writeFile(original, '%PDF')
    const owner = sender(2)
    const { token } = await prepareDragFile(
      owner.event,
      { source: { kind: 'local', filePath: original }, suggestedName: 'fig.pdf' },
      transport,
      noRemote
    )
    expect(startPreparedDrag(owner.event, token)).toBe(true)
    expect(owner.startDrag.mock.calls[0][0]).toMatchObject({ icon })
  })

  it('refuses a request that is not valid and removes what it started', async () => {
    const owner = sender(3)
    await expect(prepareDragFile(owner.event, { source: 1 }, transport, noRemote)).rejects.toThrow(
      'not valid'
    )
    await expect(
      prepareDragFile(
        owner.event,
        {
          source: { kind: 'remote', environmentId: 'e', worktree: 'w', relativePath: '../x.png' },
          suggestedName: 'x.png'
        },
        transport,
        noRemote
      )
    ).rejects.toThrow('inside the workspace')
    const left = await stat(join(paths.temp, 'aster-drag-out')).then(
      () => true,
      () => false
    )
    expect(left).toBe(true)
  })

  it('drags a picture the page drew as a private file, for that window only, under a safe name', async () => {
    const owner = sender(4)
    const { token } = await prepareDragBytes(owner.event, {
      bytes: new TextEncoder().encode('selection-png'),
      suggestedName: '../../method overview-selection.png'
    })
    expect(startPreparedDrag(sender(5).event, token)).toBe(false)
    expect(startPreparedDrag(owner.event, token)).toBe(true)
    const dragged = startedFile(owner.startDrag)
    const folder = join(paths.temp, 'aster-drag-out', token)
    expect(dirname(dragged.file)).toBe(folder)
    expect(dragged.file.endsWith('method overview-selection.png')).toBe(true)
    expect(await readFile(dragged.file, 'utf8')).toBe('selection-png')
  })

  it('refuses bytes that are missing, empty or over the drag limit, and leaves nothing behind', async () => {
    const owner = sender(6)
    const ask = (bytes: unknown) => prepareDragBytes(owner.event, { bytes, suggestedName: 'f.png' })
    await expect(ask('not bytes')).rejects.toThrow('not valid')
    await expect(ask(new Uint8Array(0))).rejects.toThrow('not valid')
    await expect(ask(new Uint8Array(DRAG_OUT_MAX_BYTES + 1))).rejects.toThrow('too large')
    const left = await readdir(join(paths.temp, 'aster-drag-out')).catch(() => [])
    expect(left).toEqual([])
  })
})
