import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { downloadFolderZip } from './runtime-folder-archive-client'
import {
  fsAppendDownloadedFileChunk,
  fsCancelDownloadedFile,
  fsFinishDownloadedFile,
  fsStartDownloadedFile,
  installRuntimeFileClientEnvironment,
  runtimeEnvironmentCall
} from './runtime-file-client-test-harness'
import { emptyArchiveSkipped } from '../../../shared/folder-archive'

installRuntimeFileClientEnvironment()

const context = {
  target: { kind: 'environment' as const, environmentId: 'env-1' },
  worktreeId: 'wt-1',
  worktreePath: '/srv/project'
}

const reply = (result: unknown) => ({
  id: 'r',
  ok: true,
  result,
  _meta: { runtimeId: 'remote-runtime' }
})
const failure = (code: string, message: string) => ({
  id: 'r',
  ok: false,
  error: { code, message },
  _meta: { runtimeId: 'remote-runtime' }
})
const base64 = (text: string): string => Buffer.from(text).toString('base64')

function chunk(offset: number, text: string, eof: boolean, extra: object = {}) {
  return {
    archiveId: 'a1',
    folderName: 'project',
    offset,
    contentBase64: base64(text),
    bytesRead: text.length,
    eof,
    filesDone: eof ? 2 : 1,
    filesTotal: 2,
    sourceBytesDone: eof ? 10 : 5,
    sourceBytesTotal: 10,
    skipped: offset === 0 ? { ...emptyArchiveSkipped(), folders: ['.git'], folderCount: 1 } : null,
    ...extra
  }
}

function field(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null && name in value
    ? Object.getOwnPropertyDescriptor(value, name)?.value
    : undefined
}

function savedBytes(): Buffer {
  return Buffer.concat(
    fsAppendDownloadedFileChunk.mock.calls.map(([args]) => {
      const content = field(args, 'contentBase64')
      return Buffer.from(typeof content === 'string' ? content : '', 'base64')
    })
  )
}

describe('downloadFolderZip', () => {
  it('pulls the host zip chunk by chunk into the save dialog file, with progress', async () => {
    fsStartDownloadedFile.mockResolvedValue({
      canceled: false,
      transferId: 't1',
      destinationPath: '/tmp/save/project.zip'
    })
    fsAppendDownloadedFileChunk.mockResolvedValue({ ok: true })
    fsFinishDownloadedFile.mockResolvedValue({
      canceled: false,
      destinationPath: '/tmp/save/project.zip'
    })
    runtimeEnvironmentCall
      .mockResolvedValueOnce(reply(chunk(0, 'ab', false)))
      .mockResolvedValueOnce(reply(chunk(2, 'cd', true)))
    const progress: (number | null)[] = []

    const outcome = await downloadFolderZip({
      context,
      folderPath: '/srv/project',
      folderName: 'project',
      onProgress: (state) => progress.push(state.fraction)
    })

    expect(fsStartDownloadedFile).toHaveBeenCalledWith({ suggestedName: 'project.zip' })
    expect(savedBytes().toString()).toBe('abcd')
    expect(runtimeEnvironmentCall.mock.calls.map(([call]) => call.params)).toEqual([
      { worktree: 'id:wt-1', relativePath: '', includeHeavy: false },
      { worktree: 'id:wt-1', relativePath: '', includeHeavy: false, archiveId: 'a1', offset: 2 }
    ])
    expect(progress).toEqual([null, 0.5, 1])
    expect(outcome).toMatchObject({
      canceled: false,
      destinationPath: '/tmp/save/project.zip',
      skipped: { folders: ['.git'], folderCount: 1 },
      viaFallback: false
    })
  })

  it('names a subfolder by its path inside the project and the full variant by its suffix', async () => {
    fsStartDownloadedFile.mockResolvedValue({ canceled: true })
    await downloadFolderZip({
      context,
      folderPath: '/srv/project/src',
      folderName: 'src',
      includeHeavy: true
    })
    expect(fsStartDownloadedFile).toHaveBeenCalledWith({ suggestedName: 'src-full.zip' })
  })

  it('does nothing when the save dialog is closed', async () => {
    fsStartDownloadedFile.mockResolvedValue({ canceled: true })
    await expect(
      downloadFolderZip({ context, folderPath: '/srv/project', folderName: 'project' })
    ).resolves.toEqual({ canceled: true })
    expect(runtimeEnvironmentCall).not.toHaveBeenCalled()
  })

  it('stops, tells the host and removes the partial file when cancelled', async () => {
    const controller = new AbortController()
    fsStartDownloadedFile.mockResolvedValue({
      canceled: false,
      transferId: 't1',
      destinationPath: '/tmp/save/project.zip'
    })
    fsAppendDownloadedFileChunk.mockImplementation(async () => {
      controller.abort()
      return { ok: true }
    })
    fsCancelDownloadedFile.mockResolvedValue({ ok: true })
    runtimeEnvironmentCall.mockImplementation(async (call) =>
      field(call.params, 'cancel') === true
        ? reply({ archiveId: 'a1', cancelled: true })
        : reply(chunk(0, 'ab', false))
    )

    await expect(
      downloadFolderZip({
        context,
        folderPath: '/srv/project',
        folderName: 'project',
        signal: controller.signal
      })
    ).resolves.toEqual({ canceled: true })

    expect(fsFinishDownloadedFile).not.toHaveBeenCalled()
    expect(fsCancelDownloadedFile).toHaveBeenCalledWith({ transferId: 't1' })
    expect(
      runtimeEnvironmentCall.mock.calls.some(([call]) => field(call.params, 'cancel') === true)
    ).toBe(true)
  })

  it('passes the host refusal through so the toast can say it in words', async () => {
    fsStartDownloadedFile.mockResolvedValue({
      canceled: false,
      transferId: 't1',
      destinationPath: '/tmp/save/project.zip'
    })
    fsCancelDownloadedFile.mockResolvedValue({ ok: true })
    runtimeEnvironmentCall.mockResolvedValue(
      failure('runtime_error', 'folder_archive_too_large:3000000000:2147483648:1')
    )
    await expect(
      downloadFolderZip({ context, folderPath: '/srv/project', folderName: 'project' })
    ).rejects.toThrow('folder_archive_too_large:3000000000:2147483648:1')
    expect(fsCancelDownloadedFile).toHaveBeenCalled()
  })

  it('reads an older server file by file, leaving out the same folders and links', async () => {
    fsStartDownloadedFile.mockResolvedValue({
      canceled: false,
      transferId: 't1',
      destinationPath: '/tmp/save/project.zip'
    })
    fsAppendDownloadedFileChunk.mockResolvedValue({ ok: true })
    fsFinishDownloadedFile.mockResolvedValue({
      canceled: false,
      destinationPath: '/tmp/save/project.zip'
    })
    const listing: Record<string, object[]> = {
      '': [
        { name: 'README.md', isDirectory: false, isSymlink: false },
        { name: 'node_modules', isDirectory: true, isSymlink: false },
        { name: 'src', isDirectory: true, isSymlink: false },
        { name: 'outside', isDirectory: false, isSymlink: true }
      ],
      src: [{ name: 'model.py', isDirectory: false, isSymlink: false }]
    }
    const contents: Record<string, string> = { 'README.md': '# hi', 'src/model.py': 'print(1)' }
    runtimeEnvironmentCall.mockImplementation(async (call) => {
      const relativePath = String(field(call.params, 'relativePath') ?? '')
      if (call.method === 'files.archive') {
        return failure('method_not_found', 'method_not_found')
      }
      if (call.method === 'files.readDir') {
        return reply(listing[relativePath] ?? [])
      }
      const text = contents[relativePath]
      return reply({ contentBase64: base64(text), bytesRead: text.length, eof: true })
    })

    const outcome = await downloadFolderZip({
      context,
      folderPath: '/srv/project',
      folderName: 'project'
    })

    expect(outcome).toMatchObject({ canceled: false, viaFallback: true })
    const files = unzipSync(savedBytes())
    expect(Object.keys(files).sort()).toEqual(['project/README.md', 'project/src/model.py'])
    expect(Buffer.from(files['project/src/model.py']).toString()).toBe('print(1)')
    expect(outcome.canceled === false && outcome.skipped).toMatchObject({
      folders: ['node_modules'],
      links: 1
    })
  })
})
