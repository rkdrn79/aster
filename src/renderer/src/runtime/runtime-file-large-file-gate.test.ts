import { describe, expect, it } from 'vitest'
import { readRuntimeFileContent } from './runtime-file-read-client'
import {
  fsReadFile,
  fsStat,
  installRuntimeFileClientEnvironment,
  runtimeEnvironmentCall
} from './runtime-file-client-test-harness'
import { LARGE_FILE_ASK_BYTES, LARGE_FILE_REFUSE_BYTES } from '../../../shared/large-file-guard'

installRuntimeFileClientEnvironment()

const local = { target: { kind: 'local' as const }, filePath: '/repo/data/run.log' }
const stat = (size: number) => ({ size, isDirectory: false, mtime: 1, ctime: 1 })

describe('Editor size guard when reading a file', () => {
  it('reads a small local file without holding it back', async () => {
    fsStat.mockResolvedValue(stat(1024))
    fsReadFile.mockResolvedValue({ content: 'hi', isBinary: false })
    await expect(readRuntimeFileContent({ ...local, largeFileGate: 'ask' })).resolves.toEqual({
      content: 'hi',
      isBinary: false
    })
  })

  it('does not read a big local file until the person says so', async () => {
    fsStat.mockResolvedValue(stat(LARGE_FILE_ASK_BYTES + 1))
    await expect(readRuntimeFileContent({ ...local, largeFileGate: 'ask' })).resolves.toEqual({
      content: '',
      isBinary: false,
      largeFile: { size: LARGE_FILE_ASK_BYTES + 1, state: 'ask' }
    })
    expect(fsReadFile).not.toHaveBeenCalled()
  })

  it('reads it after Load anyway and marks it large', async () => {
    fsStat.mockResolvedValue(stat(LARGE_FILE_ASK_BYTES + 1))
    fsReadFile.mockResolvedValue({ content: 'x'.repeat(10), isBinary: false })
    await expect(
      readRuntimeFileContent({ ...local, largeFileGate: 'allowed' })
    ).resolves.toMatchObject({
      content: 'xxxxxxxxxx',
      largeFile: { state: 'allowed' }
    })
  })

  it('refuses a huge file even after Load anyway', async () => {
    fsStat.mockResolvedValue(stat(LARGE_FILE_REFUSE_BYTES + 1))
    await expect(
      readRuntimeFileContent({ ...local, largeFileGate: 'allowed' })
    ).resolves.toMatchObject({
      largeFile: { state: 'refused' }
    })
    expect(fsReadFile).not.toHaveBeenCalled()
  })

  it('does not ask for a size unless the Editor asked for the guard', async () => {
    fsReadFile.mockResolvedValue({ content: 'hi', isBinary: false })
    await readRuntimeFileContent(local)
    expect(fsStat).not.toHaveBeenCalled()
  })

  it('does not stat an image or PDF, which the viewers page in themselves', async () => {
    fsReadFile.mockResolvedValue({ content: 'AAAA', isBinary: true, isImage: true })
    await readRuntimeFileContent({ ...local, filePath: '/repo/fig.png', largeFileGate: 'ask' })
    expect(fsStat).not.toHaveBeenCalled()
  })

  it('sizes a server file only when its first reply says it is truncated', async () => {
    const remote = {
      target: { kind: 'environment' as const, environmentId: 'env-1' },
      filePath: '/srv/p/run.log',
      relativePath: 'run.log',
      worktreeId: 'wt-1'
    }
    const reply = (result: unknown) => ({
      id: 'r',
      ok: true,
      result,
      _meta: { runtimeId: 'remote-runtime' }
    })
    runtimeEnvironmentCall.mockResolvedValueOnce(
      reply({
        worktree: 'wt-1',
        relativePath: 'run.log',
        content: 'abc',
        truncated: false,
        byteLength: 3
      })
    )
    await expect(readRuntimeFileContent({ ...remote, largeFileGate: 'ask' })).resolves.toEqual({
      content: 'abc',
      isBinary: false
    })
    expect(runtimeEnvironmentCall.mock.calls.map(([call]) => call.method)).toEqual(['files.read'])

    runtimeEnvironmentCall.mockReset()
    runtimeEnvironmentCall
      .mockResolvedValueOnce(
        reply({
          worktree: 'wt-1',
          relativePath: 'run.log',
          content: 'abc',
          truncated: true,
          byteLength: 524289
        })
      )
      .mockResolvedValueOnce(reply(stat(LARGE_FILE_ASK_BYTES * 2)))
    await expect(
      readRuntimeFileContent({ ...remote, largeFileGate: 'ask' })
    ).resolves.toMatchObject({
      content: '',
      largeFile: { size: LARGE_FILE_ASK_BYTES * 2, state: 'ask' }
    })
    expect(runtimeEnvironmentCall.mock.calls.map(([call]) => call.method)).toEqual([
      'files.read',
      'files.stat'
    ])
  })
})
