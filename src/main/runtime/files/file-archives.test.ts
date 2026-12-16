import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FOLDER_ARCHIVE_CHUNK_BYTES,
  parseFolderArchiveRefusal,
  type FolderArchiveChunk
} from '../../../shared/folder-archive'

vi.mock('./chat-scratch-file-root', () => ({
  resolveRuntimeAuthorizedPath: async (path: string) =>
    (await import('node:fs/promises')).realpath(path)
}))

import { RuntimeFileArchives } from './file-archives'

let sandbox: string

function archivesFor(path: string): RuntimeFileArchives {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the store and the resolved worktree are only passed through to mocked path authorization; only the worktree path is read.
  const host = {
    requireStore: () => ({}),
    resolveRuntimeFileTarget: async () => ({
      worktree: { id: 'wt', path },
      executionHostId: 'local'
    })
  } as never
  return new RuntimeFileArchives(host)
}

/** The next chunk of the archive; a cancelled reply is a test failure here. */
async function chunk(
  archives: RuntimeFileArchives,
  start: Parameters<RuntimeFileArchives['archiveFolder']>[1]
): Promise<FolderArchiveChunk> {
  const reply = await archives.archiveFolder('id:wt', start)
  if (!('contentBase64' in reply)) {
    throw new Error('expected a chunk')
  }
  return reply
}

beforeEach(async () => {
  sandbox = await realpath(await mkdtemp(join(tmpdir(), 'aster-archives-')))
  await mkdir(join(sandbox, 'data'))
  // Random-looking bytes do not deflate, so the zip is bigger than one chunk.
  const noise = randomBytes(900 * 1024)
  await writeFile(join(sandbox, 'data', 'blob.bin'), noise)
  await writeFile(join(sandbox, 'notes.txt'), 'hello')
})

afterEach(async () => {
  await rm(sandbox, { recursive: true, force: true })
})

async function pullAll(
  archives: RuntimeFileArchives
): Promise<{ bytes: Buffer; chunks: FolderArchiveChunk[] }> {
  const chunks: FolderArchiveChunk[] = []
  let offset = 0
  let archiveId: string | undefined
  for (;;) {
    const reply = await chunk(archives, {
      relativePath: '',
      ...(archiveId ? { archiveId, offset } : {})
    })
    archiveId = reply.archiveId
    chunks.push(reply)
    offset += reply.bytesRead
    if (reply.eof) {
      break
    }
  }
  return {
    bytes: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk.contentBase64, 'base64'))),
    chunks
  }
}

describe('RuntimeFileArchives', () => {
  it('hands a zip over one bounded chunk per call, with progress', async () => {
    const { bytes, chunks } = await pullAll(archivesFor(sandbox))
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((chunk) => chunk.bytesRead <= FOLDER_ARCHIVE_CHUNK_BYTES)).toBe(true)
    expect(chunks[0].offset).toBe(0)
    expect(chunks[0].sourceBytesTotal).toBe(900 * 1024 + 5)
    expect(chunks.at(-1)?.sourceBytesDone).toBe(900 * 1024 + 5)
    expect(chunks[0].skipped).not.toBeNull()
    const files = unzipSync(bytes)
    expect(Object.keys(files).sort()).toEqual([
      `${chunks[0].folderName}/data/blob.bin`,
      `${chunks[0].folderName}/notes.txt`
    ])
  })

  it('answers a retried offset from the copy it kept, and refuses a skipped one', async () => {
    const archives = archivesFor(sandbox)
    const first = await chunk(archives, {
      relativePath: ''
    })
    const second = await chunk(archives, {
      relativePath: '',
      archiveId: first.archiveId,
      offset: first.bytesRead
    })
    const again = await chunk(archives, {
      relativePath: '',
      archiveId: first.archiveId,
      offset: first.bytesRead
    })
    expect(again.contentBase64).toBe(second.contentBase64)
    const skipped = await archives
      .archiveFolder('id:wt', { relativePath: '', archiveId: first.archiveId, offset: 12_345_678 })
      .catch((error: Error) => parseFolderArchiveRefusal(error.message))
    expect(skipped).toEqual({ kind: 'expired' })
  })

  it('forgets an archive when cancelled, and when it is unknown', async () => {
    const archives = archivesFor(sandbox)
    const first = await chunk(archives, {
      relativePath: ''
    })
    await expect(
      archives.archiveFolder('id:wt', {
        relativePath: '',
        archiveId: first.archiveId,
        cancel: true
      })
    ).resolves.toEqual({ archiveId: first.archiveId, cancelled: true })
    const gone = await archives
      .archiveFolder('id:wt', {
        relativePath: '',
        archiveId: first.archiveId,
        offset: first.bytesRead
      })
      .catch((error: Error) => parseFolderArchiveRefusal(error.message))
    expect(gone).toEqual({ kind: 'expired' })
  })

  it('serves only a few archives at once', async () => {
    const archives = archivesFor(sandbox)
    for (let count = 0; count < 3; count += 1) {
      await archives.archiveFolder('id:wt', { relativePath: '' })
    }
    const refusal = await archives
      .archiveFolder('id:wt', { relativePath: '' })
      .catch((error: Error) => parseFolderArchiveRefusal(error.message))
    expect(refusal).toEqual({ kind: 'busy' })
  })

  it('names a file as not a folder', async () => {
    const refusal = await archivesFor(join(sandbox, 'notes.txt'))
      .archiveFolder('id:wt', { relativePath: '' })
      .catch((error: Error) => parseFolderArchiveRefusal(error.message))
    expect(refusal).toEqual({ kind: 'not-a-folder' })
  })
})
