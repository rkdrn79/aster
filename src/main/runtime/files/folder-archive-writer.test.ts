import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { planFolderArchive, streamFolderArchive } from './folder-archive-writer'
import { parseFolderArchiveRefusal } from '../../../shared/folder-archive'

let sandbox: string
let root: string

beforeEach(async () => {
  sandbox = await realpath(await mkdtemp(join(tmpdir(), 'aster-archive-')))
  root = join(sandbox, 'project')
  await mkdir(join(root, 'src', 'deep'), { recursive: true })
  await mkdir(join(root, 'empty'))
  await mkdir(join(root, 'node_modules', 'left-pad'), { recursive: true })
  await mkdir(join(root, '.git'))
  await mkdir(join(root, 'env'))
  await writeFile(join(root, 'README.md'), '# hello\n')
  await writeFile(join(root, 'src', 'model.py'), 'print("x")\n'.repeat(5000))
  await writeFile(join(root, 'src', 'deep', 'données.txt'), 'bytes')
  await writeFile(join(root, 'node_modules', 'left-pad', 'index.js'), 'module.exports = 1')
  await writeFile(join(root, '.git', 'HEAD'), 'ref: refs/heads/main')
  await writeFile(join(root, 'env', 'pyvenv.cfg'), 'home = /usr/bin')
  await writeFile(join(sandbox, 'secret.txt'), 'outside the folder')
})

afterEach(async () => {
  await rm(sandbox, { recursive: true, force: true })
})

async function zipOf(includeHeavy: boolean): Promise<{
  files: Record<string, Uint8Array>
  skipped: Awaited<ReturnType<typeof planFolderArchive>>['skipped']
}> {
  const plan = await planFolderArchive(root, { includeHeavy })
  const progress = { filesDone: 0, sourceBytesDone: 0 }
  const parts: Uint8Array[] = []
  for await (const part of streamFolderArchive(plan, root, 'project', progress, { includeHeavy })) {
    parts.push(part)
  }
  return { files: unzipSync(Buffer.concat(parts)), skipped: plan.skipped }
}

describe('folder archive', () => {
  it('zips the folder under its own name and leaves out .git, node_modules and virtualenvs', async () => {
    const { files, skipped } = await zipOf(false)
    expect(Object.keys(files).sort()).toEqual([
      'project/README.md',
      'project/empty/',
      'project/src/deep/données.txt',
      'project/src/model.py'
    ])
    expect(Buffer.from(files['project/README.md']).toString()).toBe('# hello\n')
    expect(skipped.folders.sort()).toEqual(['.git', 'env', 'node_modules'])
    expect(skipped.folderCount).toBe(3)
  })

  it('includes them when asked', async () => {
    const { files, skipped } = await zipOf(true)
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        'project/.git/HEAD',
        'project/node_modules/left-pad/index.js',
        'project/env/pyvenv.cfg'
      ])
    )
    expect(skipped.folderCount).toBe(0)
  })

  it('refuses to follow a link out of the folder and keeps one that stays inside', async () => {
    await symlink(join(sandbox, 'secret.txt'), join(root, 'leak.txt'))
    await symlink(sandbox, join(root, 'leak-dir'))
    await symlink(join(root, 'README.md'), join(root, 'alias.md'))
    const { files, skipped } = await zipOf(false)
    expect(Object.keys(files)).not.toContain('project/leak.txt')
    expect(Object.keys(files)).not.toContain('project/leak-dir')
    expect(skipped.links).toBe(2)
    // A kept link is stored as a link to a path inside the zip, never as the host's own path.
    expect(Buffer.from(files['project/alias.md']).toString()).toBe('README.md')
  })

  it('does not read a file that became a link to outside after the plan', async () => {
    const plan = await planFolderArchive(root, { includeHeavy: false })
    await rm(join(root, 'README.md'))
    await symlink(join(sandbox, 'secret.txt'), join(root, 'README.md'))
    const progress = { filesDone: 0, sourceBytesDone: 0 }
    const parts: Uint8Array[] = []
    for await (const part of streamFolderArchive(plan, root, 'project', progress, {
      includeHeavy: false
    })) {
      parts.push(part)
    }
    const files = unzipSync(Buffer.concat(parts))
    expect(Object.keys(files)).not.toContain('project/README.md')
    expect(Object.values(files).some((bytes) => Buffer.from(bytes).includes('outside'))).toBe(false)
    expect(plan.skipped.unreadable).toBe(1)
  })

  it('refuses a folder over the size limit with the numbers the message needs', async () => {
    const refusal = await planFolderArchive(root, { includeHeavy: false, maxBytes: 100 }).catch(
      (error: Error) => parseFolderArchiveRefusal(error.message)
    )
    expect(refusal).toMatchObject({ kind: 'too-large', maxBytes: 100, atLeast: true })
  })

  it('refuses a folder with too many files', async () => {
    const refusal = await planFolderArchive(root, { includeHeavy: false, maxEntries: 2 }).catch(
      (error: Error) => parseFolderArchiveRefusal(error.message)
    )
    expect(refusal).toMatchObject({ kind: 'too-many-files', maxEntries: 2 })
  })

  it('stops reading when aborted', async () => {
    const controller = new AbortController()
    const plan = await planFolderArchive(root, { includeHeavy: false })
    const progress = { filesDone: 0, sourceBytesDone: 0 }
    const stream = streamFolderArchive(plan, root, 'project', progress, {
      includeHeavy: false,
      signal: controller.signal
    })
    await stream.next()
    controller.abort()
    const drain = async (): Promise<void> => {
      for (;;) {
        if ((await stream.next()).done) {
          return
        }
      }
    }
    await expect(drain()).rejects.toThrow()
  })
})
