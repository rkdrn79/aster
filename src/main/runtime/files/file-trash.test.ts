import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  utimes,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./chat-scratch-file-root', () => ({
  resolveRuntimeAuthorizedPath: async (path: string) => (await import('node:path')).resolve(path)
}))

import { RuntimeFileTrash, purgeProjectTrash } from './file-trash'
import { PROJECT_TRASH_DIR, PROJECT_TRASH_KEEP_MS } from '../../../shared/file-trash'

let root: string

function trashFor(path: string): RuntimeFileTrash {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the store and the resolved worktree are only passed through to mocked path authorization; only the worktree path is read.
  const host = {
    requireStore: () => ({}),
    resolveRuntimeFileTarget: async () => ({
      worktree: { id: 'wt', path },
      executionHostId: 'local'
    })
  } as never
  return new RuntimeFileTrash(host)
}

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'aster-trash-')))
  await mkdir(join(root, 'results', 'run-1'), { recursive: true })
  await writeFile(join(root, 'results', 'run-1', 'metrics.json'), '{"loss":0.1}')
  await writeFile(join(root, 'model.bin'), Buffer.from([0, 1, 2, 3]))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('RuntimeFileTrash', () => {
  it('moves a folder under the project trash, where it can be moved back, instead of deleting it', async () => {
    const result = await trashFor(root).trashFileExplorerPath(
      'id:wt',
      'results',
      undefined,
      undefined,
      'local',
      new Date('2026-12-16T01:31:05.123Z')
    )
    expect(result.trashedRelativePath).toBe(`${PROJECT_TRASH_DIR}/2026-12-16T01-31-05-123Z/results`)
    await expect(stat(join(root, 'results'))).rejects.toThrow()
    await expect(
      readFile(join(root, result.trashedRelativePath, 'run-1', 'metrics.json'), 'utf8')
    ).resolves.toBe('{"loss":0.1}')
  })

  it('keeps two trashes in the same millisecond apart', async () => {
    const trash = trashFor(root)
    const at = new Date('2026-12-16T01:31:05.123Z')
    const first = await trash.trashFileExplorerPath(
      'id:wt',
      'model.bin',
      undefined,
      undefined,
      'local',
      at
    )
    await writeFile(join(root, 'model.bin'), 'again')
    const second = await trash.trashFileExplorerPath(
      'id:wt',
      'model.bin',
      undefined,
      undefined,
      'local',
      at
    )
    expect(second.trashedRelativePath).not.toBe(first.trashedRelativePath)
    await expect(readFile(join(root, first.trashedRelativePath))).resolves.toEqual(
      Buffer.from([0, 1, 2, 3])
    )
    await expect(readFile(join(root, second.trashedRelativePath), 'utf8')).resolves.toBe('again')
  })

  it('refuses the project root and anything in the trash itself', async () => {
    const trash = trashFor(root)
    await expect(
      trash.trashFileExplorerPath('id:wt', '', undefined, undefined, 'local')
    ).rejects.toThrow('files_trash_not_allowed')
    await expect(
      trash.trashFileExplorerPath('id:wt', '.aster', undefined, undefined, 'local')
    ).rejects.toThrow('files_trash_not_allowed')
    await expect(
      trash.trashFileExplorerPath(
        'id:wt',
        `${PROJECT_TRASH_DIR}/2026-12-16T01-31-05-123Z/x`,
        undefined,
        undefined,
        'local'
      )
    ).rejects.toThrow('files_trash_not_allowed')
  })

  it('refuses a path that leaves the project', async () => {
    await expect(
      trashFor(root).trashFileExplorerPath('id:wt', '../outside', undefined, undefined, 'local')
    ).rejects.toThrow('invalid_relative_path')
  })
})

describe('purgeProjectTrash', () => {
  it('removes trash older than a week, keeps newer, and leaves unknown folders alone', async () => {
    const trashRoot = join(root, PROJECT_TRASH_DIR)
    const now = new Date('2026-12-16T00:00:00.000Z')
    const old = new Date(now.getTime() - PROJECT_TRASH_KEEP_MS - 60_000)
      .toISOString()
      .replace(/[:.]/g, '-')
    const fresh = new Date(now.getTime() - PROJECT_TRASH_KEEP_MS + 60_000)
      .toISOString()
      .replace(/[:.]/g, '-')
    for (const name of [old, fresh, 'notes']) {
      await mkdir(join(trashRoot, name), { recursive: true })
      await writeFile(join(trashRoot, name, 'f.txt'), 'x')
    }
    await utimes(join(trashRoot, 'notes'), new Date(0), new Date(0))
    await expect(purgeProjectTrash(trashRoot, now)).resolves.toBe(1)
    expect((await readdir(trashRoot)).sort()).toEqual([fresh, 'notes'].sort())
  })

  it('is quiet when there is no trash yet', async () => {
    await expect(purgeProjectTrash(join(root, 'nothing'), new Date())).resolves.toBe(0)
  })
})
