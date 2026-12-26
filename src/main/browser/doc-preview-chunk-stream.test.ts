import { describe, expect, it } from 'vitest'
import { createRemoteMediaReadLimiter } from '../media/remote-media-reader'
import {
  DocPreviewFileChangedError,
  streamDocPreviewFile,
  type DocPreviewStreamChunk
} from './doc-preview-chunk-stream'

const CHUNK = 64

function fileOf(size: number): Buffer {
  return Buffer.from(Array.from({ length: size }, (_, index) => index % 251))
}

/** A server's file, served in ranges, counting how many ranges are in flight at once. */
function serverFile(file: Buffer, options: { delayMs?: number; mtimeMs?: () => number } = {}) {
  const offsets: number[] = []
  const stats = { calls: 0, inFlight: 0, maxInFlight: 0, offsets }
  const readChunk = async (offset: number, length: number): Promise<DocPreviewStreamChunk> => {
    stats.calls += 1
    stats.offsets.push(offset)
    stats.inFlight += 1
    stats.maxInFlight = Math.max(stats.maxInFlight, stats.inFlight)
    await new Promise((resolve) => setTimeout(resolve, options.delayMs ?? 1))
    stats.inFlight -= 1
    const bytes = file.subarray(offset, offset + length)
    return {
      bytes: Buffer.from(bytes),
      size: file.length,
      mtimeMs: options.mtimeMs?.() ?? 1,
      ctimeMs: 1,
      eof: offset + bytes.length >= file.length
    }
  }
  return { readChunk, stats }
}

describe('streamDocPreviewFile', () => {
  it('reads a small file in one range', async () => {
    const file = fileOf(40)
    const server = serverFile(file)
    const result = await streamDocPreviewFile({
      readChunk: server.readChunk,
      chunkBytes: CHUNK,
      maxBytes: 1_000,
      concurrency: 3,
      limiter: createRemoteMediaReadLimiter(3)
    })
    expect(result).toEqual({ kind: 'ok', bytes: file })
    expect(server.stats.calls).toBe(1)
  })

  it('assembles a large file from ranges with no more than the window in flight', async () => {
    const file = fileOf(CHUNK * 20 + 17)
    const server = serverFile(file, { delayMs: 3 })
    const progress: number[] = []
    const result = await streamDocPreviewFile({
      readChunk: server.readChunk,
      chunkBytes: CHUNK,
      maxBytes: 10_000,
      concurrency: 3,
      limiter: createRemoteMediaReadLimiter(3),
      onProgress: (loaded, total) => {
        expect(total).toBe(file.length)
        progress.push(loaded)
      }
    })
    expect(result.kind).toBe('ok')
    expect(result.kind === 'ok' && result.bytes.equals(file)).toBe(true)
    expect(server.stats.calls).toBe(21)
    expect(server.stats.maxInFlight).toBe(3)
    expect(progress[0]).toBe(CHUNK)
    expect(progress.at(-1)).toBe(file.length)
    expect([...progress].sort((a, b) => a - b)).toEqual(progress)
  })

  it('shares one server window between two files read at once', async () => {
    const limiter = createRemoteMediaReadLimiter(3)
    const a = serverFile(fileOf(CHUNK * 12), { delayMs: 3 })
    const b = serverFile(fileOf(CHUNK * 12), { delayMs: 3 })
    let inFlight = 0
    let maxInFlight = 0
    const counted =
      (read: typeof a.readChunk) =>
      async (offset: number, length: number): Promise<DocPreviewStreamChunk> => {
        inFlight += 1
        maxInFlight = Math.max(maxInFlight, inFlight)
        try {
          return await read(offset, length)
        } finally {
          inFlight -= 1
        }
      }
    const options = { chunkBytes: CHUNK, maxBytes: 10_000, concurrency: 3, limiter }
    await Promise.all([
      streamDocPreviewFile({ ...options, readChunk: counted(a.readChunk) }),
      streamDocPreviewFile({ ...options, readChunk: counted(b.readChunk) })
    ])
    expect(maxInFlight).toBe(3)
  })

  it('stops after the first range when the file is past the cap', async () => {
    const server = serverFile(fileOf(CHUNK * 50))
    const result = await streamDocPreviewFile({
      readChunk: server.readChunk,
      chunkBytes: CHUNK,
      maxBytes: CHUNK * 10,
      concurrency: 3,
      limiter: createRemoteMediaReadLimiter(3)
    })
    expect(result).toEqual({ kind: 'too-large', size: CHUNK * 50 })
    expect(server.stats.calls).toBe(1)
  })

  it('refuses from the first range without reading the rest', async () => {
    const server = serverFile(fileOf(CHUNK * 10))
    const result = await streamDocPreviewFile({
      readChunk: server.readChunk,
      chunkBytes: CHUNK,
      maxBytes: 10_000,
      concurrency: 3,
      limiter: createRemoteMediaReadLimiter(3),
      refuse: (first) => first.bytes.includes(0)
    })
    expect(result).toEqual({ kind: 'refused' })
    expect(server.stats.calls).toBe(1)
  })

  it('fails rather than splice two versions of a file rewritten mid-read', async () => {
    let version = 1
    const server = serverFile(fileOf(CHUNK * 8), {
      mtimeMs: () => {
        version += 1
        return version > 4 ? 2 : 1
      }
    })
    await expect(
      streamDocPreviewFile({
        readChunk: server.readChunk,
        chunkBytes: CHUNK,
        maxBytes: 10_000,
        concurrency: 2,
        limiter: createRemoteMediaReadLimiter(2)
      })
    ).rejects.toBeInstanceOf(DocPreviewFileChangedError)
    // The other workers stop asking once one range fails.
    expect(server.stats.calls).toBeLessThan(8)
  })
})
