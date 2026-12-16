import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  deleteRuntimePath: vi.fn(),
  writeRuntimeFile: vi.fn(),
  readRuntimeFileContent: vi.fn(),
  trashRuntimePath: vi.fn(),
  untrashRuntimePath: vi.fn(),
  undoDeletePath: vi.fn(),
  supports: vi.fn()
}))
vi.mock('@/runtime/runtime-file-mutation-client', () => ({
  deleteRuntimePath: mocks.deleteRuntimePath,
  writeRuntimeFile: mocks.writeRuntimeFile
}))
vi.mock('@/runtime/runtime-file-read-client', () => ({
  readRuntimeFileContent: mocks.readRuntimeFileContent
}))
vi.mock('@/runtime/runtime-file-trash-client', () => ({
  trashRuntimePath: mocks.trashRuntimePath,
  untrashRuntimePath: mocks.untrashRuntimePath
}))
vi.mock('@/runtime/runtime-rpc-client', () => ({
  runtimeEnvironmentSupportsCapability: mocks.supports
}))

import {
  clearFileExplorerUndoHistory,
  redoFileExplorer,
  undoFileExplorer
} from './fileExplorerUndoRedo'
import {
  deleteWithUndo,
  deletesPermanently,
  hostKeepsProjectTrash
} from './file-explorer-delete-undo'
import type { TreeNode } from './file-explorer-types'
import type { FileExplorerOperationRoute } from './file-explorer-operation-owner'

const folder: TreeNode = {
  name: 'results',
  path: '/repo/results',
  relativePath: 'results',
  isDirectory: true,
  depth: 0
}
const file: TreeNode = {
  ...folder,
  name: 'a.bin',
  path: '/repo/a.bin',
  relativePath: 'a.bin',
  isDirectory: false
}
const guard = (route: FileExplorerOperationRoute = { target: { kind: 'local' } }) => ({
  route,
  assertCurrent: () => route
})
const localContext = { target: { kind: 'local' as const }, worktreeId: 'wt', worktreePath: '/repo' }
const serverContext = {
  target: { kind: 'environment' as const, environmentId: 'env-1' },
  worktreeId: 'wt',
  worktreePath: '/srv/p'
}

beforeEach(() => {
  vi.resetAllMocks()
  clearFileExplorerUndoHistory()
  vi.stubGlobal('window', { api: { fs: { undoDeletePath: mocks.undoDeletePath } } })
})

describe('deleteWithUndo', () => {
  it('copies a small local folder first and puts it back on Undo, then trashes it again on Redo', async () => {
    mocks.deleteRuntimePath
      .mockResolvedValueOnce({ undoToken: 't1' })
      .mockResolvedValueOnce({ undoToken: 't2' })
    mocks.undoDeletePath.mockResolvedValue({ restoredPath: '/repo/results' })
    const refreshDir = vi.fn().mockResolvedValue(undefined)

    const outcome = await deleteWithUndo({
      node: folder,
      context: localContext,
      guard: guard(),
      hostTrash: false,
      refreshDir
    })

    expect(outcome).toEqual({ destination: 'trash', undoable: true })
    expect(mocks.deleteRuntimePath).toHaveBeenCalledWith(localContext, '/repo/results', true, {
      keepForUndo: true
    })
    await undoFileExplorer()
    expect(mocks.undoDeletePath).toHaveBeenCalledWith({ undoToken: 't1' })
    await redoFileExplorer()
    await undoFileExplorer()
    expect(mocks.undoDeletePath).toHaveBeenLastCalledWith({ undoToken: 't2' })
  })

  it('says a local item too big to copy cannot be undone here', async () => {
    mocks.readRuntimeFileContent.mockResolvedValue({ content: '', isBinary: true })
    mocks.deleteRuntimePath.mockResolvedValue({})
    const outcome = await deleteWithUndo({
      node: file,
      context: localContext,
      guard: guard(),
      hostTrash: false,
      refreshDir: vi.fn()
    })
    expect(outcome).toEqual({ destination: 'trash', undoable: false })
    await expect(undoFileExplorer()).resolves.toBe(false)
  })

  it('keeps a local text file as text rather than copying it', async () => {
    mocks.readRuntimeFileContent.mockResolvedValue({ content: 'hello', isBinary: false })
    mocks.deleteRuntimePath.mockResolvedValue({})
    mocks.writeRuntimeFile.mockResolvedValue({ ok: true })
    const outcome = await deleteWithUndo({
      node: { ...file, name: 'a.txt', path: '/repo/a.txt', relativePath: 'a.txt' },
      context: localContext,
      guard: guard(),
      hostTrash: false,
      refreshDir: vi.fn().mockResolvedValue(undefined)
    })
    expect(outcome.undoable).toBe(true)
    expect(mocks.deleteRuntimePath).toHaveBeenCalledWith(localContext, '/repo/a.txt', false, {
      keepForUndo: false
    })
    await undoFileExplorer()
    expect(mocks.writeRuntimeFile).toHaveBeenCalledWith(
      expect.anything(),
      '/repo/a.txt',
      'hello',
      undefined,
      expect.anything()
    )
  })

  it('moves a server item to the project trash and Undo moves it back from where it went', async () => {
    mocks.trashRuntimePath
      .mockResolvedValueOnce({
        originalRelativePath: 'results',
        trashedRelativePath: '.aster/local/trash/t1/results'
      })
      .mockResolvedValueOnce({
        originalRelativePath: 'results',
        trashedRelativePath: '.aster/local/trash/t2/results'
      })
    const route = { target: serverContext.target }
    const outcome = await deleteWithUndo({
      node: { ...folder, path: '/srv/p/results' },
      context: serverContext,
      guard: guard(route),
      hostTrash: true,
      refreshDir: vi.fn().mockResolvedValue(undefined)
    })
    expect(outcome).toEqual({ destination: 'project-trash', undoable: true })
    expect(mocks.deleteRuntimePath).not.toHaveBeenCalled()
    await undoFileExplorer()
    expect(mocks.untrashRuntimePath).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ trashedRelativePath: '.aster/local/trash/t1/results' })
    )
    await redoFileExplorer()
    await undoFileExplorer()
    expect(mocks.untrashRuntimePath).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ trashedRelativePath: '.aster/local/trash/t2/results' })
    )
  })
})

describe('where a delete can be taken back', () => {
  it('asks the server whether it keeps a project trash, and never for SSH or local hosts', async () => {
    mocks.supports.mockResolvedValue(true)
    await expect(
      hostKeepsProjectTrash({ target: { kind: 'environment', environmentId: 'e' } })
    ).resolves.toBe(true)
    await expect(hostKeepsProjectTrash({ target: { kind: 'local' } })).resolves.toBe(false)
    await expect(
      hostKeepsProjectTrash({
        target: { kind: 'environment', environmentId: 'e' },
        expectedExecutionHostId: 'ssh:nested'
      })
    ).resolves.toBe(false)
    mocks.supports.mockResolvedValue(false)
    await expect(
      hostKeepsProjectTrash({ target: { kind: 'environment', environmentId: 'e' } })
    ).resolves.toBe(false)
  })

  it('counts only a delete on a server without a project trash as permanent', async () => {
    const serverNode: TreeNode = {
      ...file,
      operationOwner: { kind: 'runtime', environmentId: 'e', executionHostId: 'runtime:e' }
    }
    mocks.supports.mockResolvedValue(false)
    await expect(deletesPermanently(serverNode)).resolves.toBe(true)
    mocks.supports.mockResolvedValue(true)
    await expect(deletesPermanently(serverNode)).resolves.toBe(false)
    await expect(deletesPermanently({ ...file, operationOwner: { kind: 'local' } })).resolves.toBe(
      false
    )
  })
})
