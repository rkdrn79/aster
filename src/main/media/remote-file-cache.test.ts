import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRemoteFileCache, type RemoteFileCache } from './remote-file-cache'

const PNG_2X3 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000020000000308060000009d74b6' +
    'a10000000d49444154789c636001000000050001a5f645400000000049454e44ae426082',
  'hex'
)

describe('remote file cache', () => {
  let directory: string
  let clock: number
  let cache: RemoteFileCache
  const make = (maxBytes = 1_000, maxEntryBytes = 600) =>
    createRemoteFileCache({ directory, maxBytes, maxEntryBytes, now: () => clock++ })

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'aster-remote-file-cache-'))
    clock = 1
    cache = make()
  })
  afterEach(async () => {
    // Why the wait: a copy is kept just after a read answers, and may still be writing.
    await new Promise((resolve) => setTimeout(resolve, 30))
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
  })

  it('misses before a put and hits the same version after it', async () => {
    const version = { size: 5, mtime: 100, ctime: 90 }
    expect(await cache.get('a', version)).toBeNull()
    await cache.put('a', version, Buffer.from('hello'))
    const hit = await cache.get('a', version)
    expect(hit?.bytes.toString()).toBe('hello')
    expect(await cache.peek('a')).toMatchObject({ size: 5, mtime: 100, ctime: 90 })
  })

  it('stops serving a copy once the server reports another mtime, size or ctime', async () => {
    await cache.put('a', { size: 5, mtime: 100, ctime: 90 }, Buffer.from('hello'))
    expect(await cache.get('a', { size: 5, mtime: 101, ctime: 90 })).toBeNull()
    expect(await cache.get('a', { size: 6, mtime: 100, ctime: 90 })).toBeNull()
    expect(await cache.get('a', { size: 5, mtime: 100, ctime: 91 })).toBeNull()
    // A listing knows size and mtime only; that is enough to match.
    expect(await cache.get('a', { size: 5, mtime: 100 })).not.toBeNull()
  })

  it('replaces the old copy of a file on disk when a new version is put', async () => {
    await cache.put('a', { size: 5, mtime: 100 }, Buffer.from('hello'))
    await cache.put('a', { size: 5, mtime: 200 }, Buffer.from('world'))
    expect((await cache.get('a', { size: 5, mtime: 200 }))?.bytes.toString()).toBe('world')
    const copies = (await readdir(directory)).filter((name) => name.endsWith('.bin'))
    expect(copies).toHaveLength(1)
  })

  it('drops the least recently used copies past its byte cap and refuses one past the entry cap', async () => {
    await cache.put('a', { size: 400, mtime: 1 }, Buffer.alloc(400, 1))
    await cache.put('b', { size: 400, mtime: 1 }, Buffer.alloc(400, 2))
    // Reading a makes b the oldest.
    expect(await cache.get('a', { size: 400, mtime: 1 })).not.toBeNull()
    await cache.put('c', { size: 400, mtime: 1 }, Buffer.alloc(400, 3))
    expect(await cache.get('b', { size: 400, mtime: 1 })).toBeNull()
    expect(await cache.get('a', { size: 400, mtime: 1 })).not.toBeNull()
    expect(await cache.get('c', { size: 400, mtime: 1 })).not.toBeNull()
    await cache.put('big', { size: 700, mtime: 1 }, Buffer.alloc(700))
    expect(await cache.peek('big')).toBeNull()
  })

  it('never keeps bytes that disagree with the version and forgets a truncated copy', async () => {
    await cache.put('a', { size: 9, mtime: 1 }, Buffer.from('short'))
    expect(await cache.peek('a')).toBeNull()
    await cache.put('b', { size: 5, mtime: 1 }, Buffer.from('hello'))
    const copy = (await readdir(directory)).find((name) => name.endsWith('.bin')) ?? ''
    await writeFile(join(directory, copy), 'he')
    expect(await cache.get('b', { size: 5, mtime: 1 })).toBeNull()
    expect(await cache.peek('b')).toBeNull()
  })

  it('remembers a picture size for the placeholder and survives a restart', async () => {
    await cache.put('img', { size: PNG_2X3.length, mtime: 7 }, PNG_2X3)
    expect(await cache.peek('img')).toMatchObject({ width: 2, height: 3 })
    await new Promise((resolve) => setTimeout(resolve, 1_100))
    const reopened = make()
    const hit = await reopened.get('img', { size: PNG_2X3.length, mtime: 7 })
    expect(hit?.dimensions).toEqual({ width: 2, height: 3 })
  })

  it('treats an unreadable folder as an empty cache', async () => {
    const broken = createRemoteFileCache({
      directory: join(directory, 'file-not-folder'),
      maxBytes: 100,
      maxEntryBytes: 100
    })
    await writeFile(join(directory, 'file-not-folder'), 'x')
    await broken.put('a', { size: 1, mtime: 1 }, Buffer.from('a'))
    expect(await broken.get('a', { size: 1, mtime: 1 })).toBeNull()
  })
})
