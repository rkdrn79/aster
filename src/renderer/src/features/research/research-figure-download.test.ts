// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted((): { present: Set<string>; sidecar: Record<string, unknown> | null } => ({
  present: new Set(),
  sidecar: null
}))
vi.mock('./research-project-files', () => ({
  projectRecordRoot: async () => '.aster',
  projectAbsolutePath: (owner: { workspacePath: string }, path: string) =>
    `${owner.workspacePath}/${path}`,
  projectFileSignature: async (_owner: unknown, path: string) => {
    if (!state.present.has(path)) {
      throw new Error(`ENOENT: ${path}`)
    }
    return { signature: '1:1', mtime: 1 }
  },
  readProjectText: async () => ''
}))
vi.mock('./research-figure-preview', () => ({
  readFigurePreviewSidecar: async () => state.sidecar
}))
vi.mock('./research-project-images', () => ({
  pairedServerAddress: (owner: { hostId: string }, relativePath: string) =>
    owner.hostId.startsWith('runtime:')
      ? {
          target: { kind: 'environment', environmentId: 'gpu-1' },
          worktree: 'id:wt-1',
          relativePath,
          expectedEnvironmentPairingRevision: 3
        }
      : null,
  readProjectBytes: async () => new TextEncoder().encode('ssh bytes')
}))
vi.mock('@/lib/reveal-in-file-manager', () => ({
  getRevealInFileManagerLabel: () => 'Reveal in Finder',
  revealInFileManager: vi.fn()
}))

import {
  downloadProjectFile,
  figureDownloadFileName,
  figureDownloadItems,
  plotDownloadItems
} from './research-figure-download'

const server = { hostId: 'runtime:gpu-1', workspaceId: 'wt-1', workspacePath: '/srv/denoisers' }
const mac = { hostId: 'local', workspaceId: 'wt-2', workspacePath: '/Users/me/denoisers' }
const ssh = { hostId: 'ssh:box', workspaceId: 'wt-3', workspacePath: '/home/me/denoisers' }
const figure = { folder: '.aster/figures', slug: 'method-overview' }

describe('figure download', () => {
  const saveCopy = vi.fn()
  const saveBytes = vi.fn()
  beforeEach(() => {
    state.present = new Set()
    state.sidecar = null
    saveCopy.mockReset().mockResolvedValue({ canceled: false, destinationPath: '/d/x' })
    saveBytes.mockReset().mockResolvedValue({ canceled: false, destinationPath: '/d/y' })
    Reflect.set(window, 'api', { mediaPreview: { saveCopy, saveBytes }, fs: {} })
  })
  afterEach(() => {
    Reflect.deleteProperty(window, 'api')
  })

  it('names every copy after the figure', () => {
    expect(
      (['png', 'print', 'pdf', 'svg', 'source'] as const).map((format) =>
        figureDownloadFileName('method-overview', format)
      )
    ).toEqual([
      'method-overview.png',
      'method-overview-150dpi.png',
      'method-overview.pdf',
      'method-overview.svg',
      'method-overview.excalidraw'
    ])
  })

  it('offers each format with whether its file is there, and says when the PDF is a server draft', async () => {
    state.present = new Set([
      '.aster/cache/figures/method-overview.png',
      '.aster/figures/method-overview.pdf',
      '.aster/figures/method-overview.excalidraw'
    ])
    state.sidecar = { renderer: 'host', pdf: 'raster-draft' }
    const items = await figureDownloadItems(server, figure)
    expect(items.map((item) => [item.format, item.path, item.available])).toEqual([
      ['png', '.aster/cache/figures/method-overview.png', true],
      ['print', '.aster/cache/figures/method-overview.print.png', false],
      ['pdf', '.aster/figures/method-overview.pdf', true],
      ['svg', '.aster/figures/method-overview.svg', false],
      ['source', '.aster/figures/method-overview.excalidraw', true]
    ])
    expect(items.find((item) => item.format === 'pdf')?.rasterDraft).toBe(true)
    state.sidecar = { renderer: 'editor' }
    expect((await figureDownloadItems(server, figure)).some((item) => item.rasterDraft)).toBe(false)
  })

  it('offers a plot its PNG, PDF and SVG', async () => {
    state.present = new Set(['.aster/figures/sink-built.png'])
    const items = await plotDownloadItems(server, { folder: '.aster/figures', slug: 'sink-built' })
    expect(items.map((item) => [item.fileName, item.available])).toEqual([
      ['sink-built.png', true],
      ['sink-built.pdf', false],
      ['sink-built.svg', false]
    ])
  })

  it('has main stream a paired server file, pinned to its pairing', async () => {
    await downloadProjectFile(server, '.aster/figures/method-overview.pdf', 'method-overview.pdf')
    expect(saveCopy).toHaveBeenCalledWith({
      source: {
        kind: 'remote',
        environmentId: 'gpu-1',
        worktree: 'id:wt-1',
        relativePath: '.aster/figures/method-overview.pdf',
        expectedEnvironmentPairingRevision: 3
      },
      suggestedName: 'method-overview.pdf'
    })
  })

  it('has main copy a file on this Mac inside its project only', async () => {
    await downloadProjectFile(mac, '.aster/figures/a.svg', 'a.svg')
    expect(saveCopy).toHaveBeenCalledWith({
      source: {
        kind: 'local',
        filePath: '/Users/me/denoisers/.aster/figures/a.svg',
        access: { kind: 'research-workspace', workspacePath: '/Users/me/denoisers' }
      },
      suggestedName: 'a.svg'
    })
  })

  it('reads an SSH host file here and hands the bytes to the save dialog', async () => {
    await downloadProjectFile(ssh, '.aster/figures/a.png', 'a.png')
    expect(saveCopy).not.toHaveBeenCalled()
    expect(saveBytes).toHaveBeenCalledWith({
      bytes: new TextEncoder().encode('ssh bytes'),
      suggestedName: 'a.png'
    })
  })
})
