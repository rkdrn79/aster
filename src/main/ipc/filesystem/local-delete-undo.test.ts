import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  DELETE_UNDO_MAX_BYTES,
  DELETE_UNDO_MAX_ENTRIES,
  createDeleteUndoSnapshots
} from './local-delete-undo'

let sandbox: string

beforeEach(async () => {
  sandbox = await mkdtemp(join(tmpdir(), 'aster-delete-undo-'))
})
afterEach(async () => {
  await rm(sandbox, { recursive: true, force: true })
})

describe('delete undo snapshots', () => {
  it('puts a deleted folder back as it was, links included', async () => {
    const snapshots = createDeleteUndoSnapshots(join(sandbox, 'kept'))
    const folder = join(sandbox, 'results')
    await mkdir(join(folder, 'run-1'), { recursive: true })
    await writeFile(join(folder, 'run-1', 'metrics.json'), '{"loss":0.1}')
    await writeFile(join(folder, 'model.bin'), Buffer.from([0, 255, 7]))
    await symlink('model.bin', join(folder, 'latest.bin'))

    const token = await snapshots.capture(folder)
    expect(token).not.toBeNull()
    await rm(folder, { recursive: true })
    await expect(snapshots.restore(token!)).resolves.toEqual({ restoredPath: folder })

    await expect(readFile(join(folder, 'run-1', 'metrics.json'), 'utf8')).resolves.toBe(
      '{"loss":0.1}'
    )
    await expect(readFile(join(folder, 'model.bin'))).resolves.toEqual(Buffer.from([0, 255, 7]))
    expect((await stat(join(folder, 'latest.bin'))).isFile()).toBe(true)
  })

  it('refuses to put a copy over something that is there now, and keeps the copy', async () => {
    const snapshots = createDeleteUndoSnapshots(join(sandbox, 'kept'))
    const file = join(sandbox, 'weights.pt')
    await writeFile(file, 'old')
    const token = await snapshots.capture(file)
    await rm(file)
    await writeFile(file, 'new')
    await expect(snapshots.restore(token!)).rejects.toThrow('already at the original path')
    await expect(readFile(file, 'utf8')).resolves.toBe('new')
    await rm(file)
    await expect(snapshots.restore(token!)).resolves.toEqual({ restoredPath: file })
    await expect(readFile(file, 'utf8')).resolves.toBe('old')
  })

  it('keeps no copy of a big item, so it goes to the Trash alone', async () => {
    const snapshots = createDeleteUndoSnapshots(join(sandbox, 'kept'))
    const big = join(sandbox, 'big.bin')
    await writeFile(big, Buffer.alloc(DELETE_UNDO_MAX_BYTES + 1))
    await expect(snapshots.capture(big)).resolves.toBeNull()

    const many = join(sandbox, 'many')
    await mkdir(many)
    for (let index = 0; index <= DELETE_UNDO_MAX_ENTRIES; index += 1) {
      await writeFile(join(many, `f${index}`), '')
    }
    await expect(snapshots.capture(many)).resolves.toBeNull()
  })

  it('forgets a copy once it is used, and one it never held', async () => {
    const snapshots = createDeleteUndoSnapshots(join(sandbox, 'kept'))
    const file = join(sandbox, 'a.bin')
    await writeFile(file, 'a')
    const token = (await snapshots.capture(file))!
    await rm(file)
    await snapshots.restore(token)
    await expect(snapshots.restore(token)).rejects.toThrow('gone')
    await expect(snapshots.restore('nope')).rejects.toThrow('gone')
  })

  it('drops the oldest copies past twenty', async () => {
    const snapshots = createDeleteUndoSnapshots(join(sandbox, 'kept'))
    const tokens: string[] = []
    for (let index = 0; index < 22; index += 1) {
      const file = join(sandbox, `f${index}.bin`)
      await writeFile(file, String(index))
      tokens.push((await snapshots.capture(file))!)
    }
    await expect(snapshots.restore(tokens[0])).rejects.toThrow('gone')
    await rm(join(sandbox, 'f21.bin'))
    await expect(snapshots.restore(tokens[21])).resolves.toBeDefined()
  })
})
