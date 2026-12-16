import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRemoteFileCache, type RemoteFileCache } from './remote-file-cache'
import {
  readRemoteFile,
  REMOTE_FILE_BLOCK_BYTES,
  REMOTE_FILE_CHANGED_MESSAGE,
  RemoteFileTooLargeError,
  resetRemoteFileReadsForTests
} from './remote-file-read'
import {
  createRemoteMediaReadLimiter,
  RemoteRuntimeCallError,
  type RemoteMediaTransport
} from './remote-media-reader'

const address = { environmentId: 'env-1', worktree: 'id:wt-1', relativePath: 'figs/a.png' }

/** A paired host serving one file, counting calls and how many ran at once. */
type FakeHost = {
  bytes: Buffer
  mtime: number
  calls: string[]
  inFlight: number
  maxInFlight: number
  /** Runs after the second block is served, to rewrite the file mid-read. */
  afterSecondBlock: (() => void) | null
  legacy: boolean
}

function fakeHost(initial: Buffer, mtime = 1_000) {
  const host: FakeHost = {
    bytes: initial,
    mtime,
    calls: [],
    inFlight: 0,
    maxInFlight: 0,
    afterSecondBlock: null,
    legacy: false
  }
  const transport: RemoteMediaTransport = async (_address, method, params) => {
    host.calls.push(method)
    host.inFlight += 1
    host.maxInFlight = Math.max(host.maxInFlight, host.inFlight)
    await new Promise((resolve) => setTimeout(resolve, 5))
    host.inFlight -= 1
    if (host.legacy && method !== 'files.readPreview') {
      throw new RemoteRuntimeCallError('method_not_found', 'Unknown method')
    }
    if (method === 'files.stat') {
      return { size: host.bytes.length, mtime: host.mtime, ctime: host.mtime, isDirectory: false }
    }
    if (method === 'files.readPreview') {
      return { content: host.bytes.toString('base64'), isBinary: true, isImage: true }
    }
    const offset = Number(params.offset)
    const slice = host.bytes.subarray(offset, offset + Number(params.length))
    const result = {
      contentBase64: slice.toString('base64'),
      bytesRead: slice.length,
      eof: offset + slice.length >= host.bytes.length
    }
    if (offset === REMOTE_FILE_BLOCK_BYTES && host.afterSecondBlock) {
      host.afterSecondBlock()
      host.afterSecondBlock = null
    }
    return result
  }
  return { host, transport }
}

describe('remote file read', () => {
  let directory: string
  let cache: RemoteFileCache
  beforeEach(async () => {
    resetRemoteFileReadsForTests()
    directory = await mkdtemp(join(tmpdir(), 'aster-remote-file-read-'))
    cache = createRemoteFileCache({ directory, maxBytes: 64 << 20, maxEntryBytes: 32 << 20 })
  })
  afterEach(async () => {
    // Why the wait: a copy is kept just after a read answers, and may still be writing.
    await new Promise((resolve) => setTimeout(resolve, 30))
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
  })

  it('reads a small file in one round trip: the stat and the first block together', async () => {
    const { host, transport } = fakeHost(Buffer.from('tiny picture'))
    const read = await readRemoteFile(address, transport, { cache, maxBytes: 1 << 20 })
    expect(read.bytes.toString()).toBe('tiny picture')
    expect(read.fromCache).toBe(false)
    expect(host.calls).toEqual(['files.stat', 'files.readChunk'])
    // Both were in flight together: one round trip.
    expect(host.maxInFlight).toBe(2)
  })

  it('reads a large file in parallel blocks and checks it was not rewritten before keeping it', async () => {
    const bytes = Buffer.alloc(REMOTE_FILE_BLOCK_BYTES * 5 + 17, 7)
    const { host, transport } = fakeHost(bytes)
    const read = await readRemoteFile(address, transport, {
      cache,
      maxBytes: 64 << 20,
      verifyBeforeReturn: true,
      limiter: createRemoteMediaReadLimiter(4, 64)
    })
    expect(read.bytes.equals(bytes)).toBe(true)
    expect(host.calls.filter((call) => call === 'files.readChunk')).toHaveLength(6)
    // One stat before, one after the blocks.
    expect(host.calls.filter((call) => call === 'files.stat')).toHaveLength(2)
    expect(host.maxInFlight).toBe(4)
  })

  it('answers a reopen from the cache with only a stat', async () => {
    const { host, transport } = fakeHost(Buffer.from('cached picture'))
    await readRemoteFile(address, transport, { cache, maxBytes: 1 << 20, verifyBeforeReturn: true })
    host.calls.length = 0
    const again = await readRemoteFile(address, transport, { cache, maxBytes: 1 << 20 })
    expect(again.fromCache).toBe(true)
    expect(again.bytes.toString()).toBe('cached picture')
    expect(host.calls).toEqual(['files.stat'])
  })

  it('answers with no call at all when a listing already named the cached version', async () => {
    const { host, transport } = fakeHost(Buffer.from('listed picture'), 4_242)
    await readRemoteFile(address, transport, { cache, maxBytes: 1 << 20, verifyBeforeReturn: true })
    host.calls.length = 0
    const again = await readRemoteFile(address, transport, {
      cache,
      maxBytes: 1 << 20,
      knownVersion: { size: 14, mtime: 4_242 }
    })
    expect(again.fromCache).toBe(true)
    expect(host.calls).toEqual([])
  })

  it('reads the file again once its mtime changes', async () => {
    const { host, transport } = fakeHost(Buffer.from('first'))
    await readRemoteFile(address, transport, { cache, maxBytes: 1 << 20, verifyBeforeReturn: true })
    host.bytes = Buffer.from('second')
    host.mtime += 1
    const again = await readRemoteFile(address, transport, { cache, maxBytes: 1 << 20 })
    expect(again.fromCache).toBe(false)
    expect(again.bytes.toString()).toBe('second')
  })

  it('refuses a file rewritten between its blocks and keeps no copy of it', async () => {
    const bytes = Buffer.alloc(REMOTE_FILE_BLOCK_BYTES * 2 + 1, 1)
    const { host, transport } = fakeHost(bytes)
    host.afterSecondBlock = () => {
      host.mtime += 5
    }
    await expect(
      readRemoteFile(address, transport, { cache, maxBytes: 64 << 20, verifyBeforeReturn: true })
    ).rejects.toThrow(REMOTE_FILE_CHANGED_MESSAGE)
    expect(
      await cache.peek(
        JSON.stringify([address.environmentId, address.worktree, address.relativePath])
      )
    ).toBeNull()
  })

  it('refuses a file past the cap before reading a block of it', async () => {
    const { transport } = fakeHost(Buffer.alloc(2_000))
    await expect(
      readRemoteFile(address, transport, { cache: null, maxBytes: 1_000 })
    ).rejects.toBeInstanceOf(RemoteFileTooLargeError)
  })

  it('shares one read between callers asking for the same file at once', async () => {
    const { host, transport } = fakeHost(Buffer.from('shared'))
    const [left, right] = await Promise.all([
      readRemoteFile(address, transport, { cache, maxBytes: 1 << 20 }),
      readRemoteFile(address, transport, { cache, maxBytes: 1 << 20 })
    ])
    expect(left.bytes.toString()).toBe('shared')
    expect(right.bytes).toBe(left.bytes)
    expect(host.calls).toHaveLength(2)
  })

  it('falls back to the one-reply preview on a host from before files.stat', async () => {
    const { host, transport } = fakeHost(Buffer.from('old host picture'))
    host.legacy = true
    const read = await readRemoteFile(address, transport, { cache, maxBytes: 1 << 20 })
    expect(read.bytes.toString()).toBe('old host picture')
    expect(host.calls).toContain('files.readPreview')
  })
})
