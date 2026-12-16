import { gzipSync } from 'node:zlib'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, input: unknown) => Promise<unknown>>()
}))
vi.mock('electron', () => ({
  app: { getPath: () => '/nonexistent' },
  BrowserWindow: { fromWebContents: () => null },
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, input: unknown) => Promise<unknown>) =>
      handlers.set(channel, handler)
  },
  protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() }
}))
vi.mock('../ipc/runtime-environments/runtime-environment-transport-routing', () => ({
  callRuntimeEnvironment: vi.fn()
}))
vi.mock('../startup/main-process-state', () => ({ mainProcessState: { store: null } }))
vi.mock('../media/remote-file-store', () => ({ sharedRemoteFileCache: () => null }))
vi.mock('./research-repository', () => ({
  readResearchDocument: async () => ({ experiments: [] })
}))

import { resetRemoteFileReadsForTests } from '../media/remote-file-read'
import { RemoteRuntimeCallError, type RemoteMediaTransport } from '../media/remote-media-reader'
import { registerResearchSynctexIpcHandlers } from './research-synctex-ipc'
import { lookupSynctexRanges, lookupSynctexSource } from './research-synctex-lookup'
import {
  MAX_REMOTE_SYNCTEX_BYTES,
  createRemoteSynctexReader,
  hostProjectPathMapper
} from './research-synctex-remote'

// TeX scaled points for a position in PDF points, as Tectonic writes them with Unit:1.
const sp = (bp: number): number => Math.round((bp * 65536 * 72.27) / 72)
const box = (input: number, line: number, x: number, y: number): string =>
  `(${input},${line}:${sp(x)},${sp(y)}:${sp(300)},${sp(8)},${sp(2)}`
const glue = (input: number, line: number, x: number, y: number): string =>
  `g${input},${line}:${sp(x)},${sp(y)}`

/** A Tectonic map: main.tex line 4 at y=200, sections/method.tex lines 2 and 3 at y=300. */
function synctexMap(folder: string, mainLine = 4): Buffer {
  const text = [
    'SyncTeX Version:1',
    `Input:1:${folder}/paper/main.tex`,
    'Input:2:',
    `Input:3:${folder}/paper/sections/method.tex`,
    'Output:pdf',
    'Magnification:1000',
    'Unit:1',
    'X Offset:0',
    'Y Offset:0',
    'Content:',
    '{1',
    box(1, mainLine, 100, 200),
    glue(1, mainLine, 150, 200),
    glue(1, mainLine + 1, 220, 200),
    box(2, 9, 100, 250),
    box(3, 2, 100, 300),
    glue(3, 2, 160, 300),
    glue(3, 3, 240, 300),
    '}1',
    ''
  ].join('\n')
  return gzipSync(text)
}

const PDF = '.aster/latex-build/project/0123456789ab/main.pdf'
const MAP = '.aster/latex-build/project/0123456789ab/main.synctex.gz'
type ServerFile = { bytes: Buffer; mtime: number; size?: number }

/** A paired server's `files.*` for one project, reachable as env-1 / id:wt-1. */
function fakeServer(files: Record<string, ServerFile>) {
  const state = { offline: false }
  const reads: string[] = []
  const transport: RemoteMediaTransport = async (address, method, params) => {
    if (state.offline) {
      throw new Error('connect ECONNREFUSED 10.0.0.2:6768')
    }
    const file = files[String(params.relativePath)]
    if (address.environmentId !== 'env-1' || params.worktree !== 'id:wt-1' || !file) {
      throw new RemoteRuntimeCallError('runtime_error', 'ENOENT: no such file or directory')
    }
    if (method === 'files.stat') {
      return { size: file.size ?? file.bytes.length, mtime: file.mtime, isDirectory: false }
    }
    if (method === 'files.readChunk') {
      reads.push(String(params.relativePath))
      const offset = Number(params.offset)
      const chunk = file.bytes.subarray(offset, offset + Number(params.length))
      return { contentBase64: chunk.toString('base64'), bytesRead: chunk.length }
    }
    throw new RemoteRuntimeCallError('method_not_found', method)
  }
  return { files, reads, state, transport }
}

function builtProject(folder: string): Record<string, ServerFile> {
  return {
    [PDF]: { bytes: Buffer.from('%PDF-1.5'), mtime: 10_000 },
    [MAP]: { bytes: synctexMap(folder), mtime: 10_200 },
    'paper/main.tex': { bytes: Buffer.from('tex'), mtime: 9_000 },
    'paper/sections/method.tex': { bytes: Buffer.from('tex'), mtime: 9_000 }
  }
}

const project = { environmentId: 'env-1', worktree: 'id:wt-1', rootPath: '/srv/proj' }

beforeEach(() => {
  handlers.clear()
  resetRemoteFileReadsForTests()
})

describe('hostProjectPathMapper', () => {
  it('turns recorded host paths into project paths and leaves the rest out', () => {
    const map = hostProjectPathMapper('/srv/proj/', [], [])
    expect(map('/srv/proj/paper/./sections//method.tex')).toBe('paper/sections/method.tex')
    expect(map('/srv/project-old/main.tex')).toBeNull()
    expect(map('/srv/proj')).toBeNull()
    expect(map('')).toBeNull()
  })

  it('finds the real folder of a project registered through a symlink by its main file', () => {
    const inputs = ['/data/proj/paper/main.tex', '/data/proj/extra/paper/main.tex']
    const map = hostProjectPathMapper('/home/me/proj', inputs, ['paper/main.tex', '../main.tex'])
    expect(map('/data/proj/paper/main.tex')).toBe('paper/main.tex')
    // A same-named file deeper inside does not move the root.
    expect(map('/data/proj/extra/paper/main.tex')).toBe('extra/paper/main.tex')
    expect(hostProjectPathMapper('/home/me/proj', inputs, [])(inputs[0])).toBeNull()
  })

  it('maps a Windows host build', () => {
    const map = hostProjectPathMapper('C:\\Users\\me\\proj', [], [])
    expect(map('C:\\Users\\me\\proj\\paper\\main.tex')).toBe('paper/main.tex')
  })
})

describe('createRemoteSynctexReader', () => {
  it('reads the map once per build and looks it up in project paths', async () => {
    const server = fakeServer(builtProject('/srv/proj'))
    const reader = createRemoteSynctexReader({ transport: server.transport, cache: () => null })
    const first = await reader.open(project, PDF, [])
    if ('status' in first) {
      throw new Error(first.message)
    }
    expect(await lookupSynctexSource(first, 1, 130, 197)).toEqual({
      status: 'ok',
      sourcePath: 'paper/main.tex',
      line: 4
    })
    expect(await lookupSynctexSource(first, 1, 200, 297)).toMatchObject({
      sourcePath: 'paper/sections/method.tex',
      line: 3
    })
    await reader.open(project, PDF, [])
    expect(server.reads).toEqual([MAP])

    // A rebuild moves the paragraph to line 6; the new map is read, not the kept one.
    server.files[MAP] = { bytes: synctexMap('/srv/proj', 6), mtime: 20_200 }
    server.files[PDF] = { bytes: Buffer.from('%PDF-1.5'), mtime: 20_000 }
    const rebuilt = await reader.open(project, PDF, [])
    expect(server.reads).toEqual([MAP, MAP])
    expect('status' in rebuilt ? null : await lookupSynctexSource(rebuilt, 1, 130, 197)).toEqual({
      status: 'ok',
      sourcePath: 'paper/main.tex',
      line: 6
    })
  })

  it('flags selected lines whose file changed on the server after the build', async () => {
    const server = fakeServer(builtProject('/srv/proj'))
    const reader = createRemoteSynctexReader({ transport: server.transport, cache: () => null })
    const selection = [{ x: 100, y: 290, width: 300, height: 12 }]
    const open = async () => {
      const map = await reader.open(project, PDF, [])
      return 'status' in map ? map : lookupSynctexRanges(map, 1, selection)
    }
    expect(await open()).toEqual({
      status: 'ok',
      ranges: [{ sourcePath: 'paper/sections/method.tex', startLine: 2, endLine: 3 }],
      stale: false
    })
    server.files['paper/sections/method.tex'].mtime = 30_000
    expect(await open()).toMatchObject({ status: 'ok', stale: true })
  })

  it('asks for an Aster build when the map is missing, older than the PDF or too large', async () => {
    const files = builtProject('/srv/proj')
    const server = fakeServer(files)
    const reader = createRemoteSynctexReader({ transport: server.transport, cache: () => null })
    files[MAP].mtime = 5_000
    expect(await reader.open(project, PDF, [])).toMatchObject({
      status: 'unavailable',
      message: 'Compile the PDF in Aster to link it with the TeX.'
    })
    delete files[MAP]
    expect(await reader.open(project, PDF, [])).toMatchObject({ status: 'unavailable' })
    files[MAP] = { bytes: Buffer.alloc(1), mtime: 10_200, size: MAX_REMOTE_SYNCTEX_BYTES + 1 }
    expect(await reader.open(project, PDF, [])).toMatchObject({
      status: 'unavailable',
      message: 'This PDF is too large to link with its TeX.'
    })
    expect(server.reads).toEqual([])
  })
})

describe('researchSynctex IPC for a server project', () => {
  // Registered through a symlink: the server's build recorded /data/proj.
  const workspace = { hostId: 'runtime:env-1', workspaceId: 'wt-1', workspacePath: '/home/me/proj' }
  const invoke = (channel: string, input: unknown) => {
    const handler = handlers.get(`researchSynctex:${channel}`)
    if (!handler) {
      throw new Error(`no ${channel} handler`)
    }
    return handler({}, input)
  }

  it('links the PDF and TeX both ways through the server’s file reads', async () => {
    registerResearchSynctexIpcHandlers(fakeServer(builtProject('/data/proj')).transport)
    const target = { workspace, pdfPath: PDF, mainSourcePath: 'paper/main.tex' }
    expect(await invoke('sourceAt', { ...target, pageNumber: 1, x: 130, y: 197 })).toEqual({
      status: 'ok',
      sourcePath: 'paper/main.tex',
      line: 4
    })
    const forward = await invoke('pdfAt', {
      workspace,
      pdfPath: PDF,
      sourcePath: 'paper/sections/method.tex',
      line: 2
    })
    expect(forward).toMatchObject({ status: 'ok', pageNumber: 1 })
    expect(
      await invoke('sourceRanges', {
        ...target,
        pageNumber: 1,
        rects: [{ x: 100, y: 290, width: 300, height: 12 }]
      })
    ).toMatchObject({ status: 'ok', ranges: [{ sourcePath: 'paper/sections/method.tex' }] })
  })

  it('says quietly that the server is not connected', async () => {
    const server = fakeServer(builtProject('/srv/proj'))
    server.state.offline = true
    registerResearchSynctexIpcHandlers(server.transport)
    expect(
      await invoke('sourceAt', { workspace, pdfPath: PDF, pageNumber: 1, x: 130, y: 197 })
    ).toMatchObject({ status: 'unavailable', reason: 'server-offline' })
  })

  it('refuses paths outside the project, plain SSH hosts and ambiguous owners', async () => {
    registerResearchSynctexIpcHandlers(fakeServer(builtProject('/srv/proj')).transport)
    const at = { pageNumber: 1, x: 130, y: 197 }
    expect(
      await invoke('sourceAt', { workspace, pdfPath: '../other/main.pdf', ...at })
    ).toMatchObject({ status: 'error' })
    expect(
      await invoke('pdfAt', { workspace, pdfPath: PDF, sourcePath: '../secret.tex', line: 1 })
    ).toMatchObject({ status: 'error' })
    expect(
      await invoke('sourceAt', {
        workspace: { ...workspace, hostId: 'ssh:box' },
        pdfPath: PDF,
        ...at
      })
    ).toMatchObject({ status: 'unavailable' })
    const experimentId = '00000000-0000-4000-8000-000000000001'
    // An older caller naming an Experiment still passes the schema.
    expect(await invoke('sourceAt', { experimentId, pdfPath: PDF, ...at })).toMatchObject({
      status: 'unavailable'
    })
    expect(() => invoke('sourceAt', { experimentId, workspace, pdfPath: PDF, ...at })).toThrow()
    expect(() => invoke('sourceAt', { pdfPath: PDF, ...at })).toThrow()
  })
})
