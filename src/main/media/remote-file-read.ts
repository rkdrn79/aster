import type { RasterImageDimensions } from '../../shared/raster-image-dimensions'
import type { RuntimeFileReadChunkResult } from '../../shared/runtime-types'
import type { RemoteFileCache, RemoteFileVersion } from './remote-file-cache'
import {
  createRemoteMediaReadLimiter,
  RemoteRuntimeCallError,
  type RemoteMediaAddress,
  type RemoteMediaReadLimiter,
  type RemoteMediaTransport
} from './remote-media-reader'

/** Under `files.readChunk`'s 512 KiB cap and a multiple of 3, so a block's base64 has no padding. */
export const REMOTE_FILE_BLOCK_BYTES = 384 * 1024

/**
 * Four whole-file reads in flight across every remote image and download, the other half of the
 * per-host RPC queue from video's four. A figure list asks for every visible thumbnail at once, so
 * the queue behind them is long rather than refused.
 */
export const remoteFileReadLimiter = createRemoteMediaReadLimiter(4, 1_024)

export type RemoteFileSnapshot = RemoteFileVersion & { isDirectory: boolean }

export type RemoteFileRead = {
  bytes: Buffer
  version: RemoteFileVersion
  dimensions: RasterImageDimensions | null
  /** True when no byte crossed the link. */
  fromCache: boolean
}

export class RemoteFileTooLargeError extends Error {
  constructor(readonly size: number) {
    super(`The file is too large to open here (${Math.round(size / 1024 / 1024)} MB).`)
    this.name = 'RemoteFileTooLargeError'
  }
}

export const REMOTE_FILE_CHANGED_MESSAGE =
  'The file changed on the server while it was loading. Try again.'

function isSnapshot(value: unknown): value is RemoteFileSnapshot {
  return (
    typeof value === 'object' &&
    value !== null &&
    'size' in value &&
    Number.isSafeInteger(value.size) &&
    Number(value.size) >= 0 &&
    'mtime' in value &&
    typeof value.mtime === 'number' &&
    'isDirectory' in value &&
    typeof value.isDirectory === 'boolean'
  )
}

function isChunk(value: unknown): value is RuntimeFileReadChunkResult {
  return (
    typeof value === 'object' &&
    value !== null &&
    'contentBase64' in value &&
    typeof value.contentBase64 === 'string' &&
    'bytesRead' in value &&
    typeof value.bytesRead === 'number'
  )
}

/** One cache entry per file on its host; the version decides whether the copy still holds. */
export function remoteFileCacheKey(address: RemoteMediaAddress): string {
  return JSON.stringify([address.environmentId, address.worktree, address.relativePath])
}

function versionOf(snapshot: RemoteFileSnapshot): RemoteFileVersion {
  return {
    size: snapshot.size,
    mtime: snapshot.mtime,
    ...(typeof snapshot.ctime === 'number' ? { ctime: snapshot.ctime } : {})
  }
}

type ReadOptions = {
  cache: RemoteFileCache | null
  maxBytes: number
  limiter?: RemoteMediaReadLimiter
  signal?: AbortSignal
  /** The file's size and mtime as a listing already showed them: a cached copy of exactly that
   *  version answers without a call to the host. */
  knownVersion?: RemoteFileVersion
  /** Re-checks the file after a multi-block read before answering (downloads); otherwise the check
   *  only decides whether the copy is kept. */
  verifyBeforeReturn?: boolean
}

const inFlight = new Map<string, Promise<RemoteFileRead>>()

/**
 * A whole file of a paired runtime: from this Mac's cache while its version holds, else in
 * 384 KiB blocks read four at a time. A file with no cached copy has its first block asked for
 * together with its stat, so anything up to one block arrives in a single round trip.
 */
export function readRemoteFile(
  address: RemoteMediaAddress,
  transport: RemoteMediaTransport,
  options: ReadOptions
): Promise<RemoteFileRead> {
  const key = remoteFileCacheKey(address)
  const shareKey = JSON.stringify([key, options.maxBytes, options.verifyBeforeReturn === true])
  const running = inFlight.get(shareKey)
  if (running) {
    return running
  }
  const read = readRemoteFileOnce(address, transport, key, options).finally(() => {
    if (inFlight.get(shareKey) === read) {
      inFlight.delete(shareKey)
    }
  })
  inFlight.set(shareKey, read)
  return read
}

async function readRemoteFileOnce(
  address: RemoteMediaAddress,
  transport: RemoteMediaTransport,
  key: string,
  {
    cache,
    maxBytes,
    limiter = remoteFileReadLimiter,
    signal,
    knownVersion,
    verifyBeforeReturn
  }: ReadOptions
): Promise<RemoteFileRead> {
  if (knownVersion && cache) {
    const hit = await cache.get(key, knownVersion)
    if (hit) {
      return {
        bytes: hit.bytes,
        version: knownVersion,
        dimensions: hit.dimensions,
        fromCache: true
      }
    }
  }
  const call = (method: 'files.stat' | 'files.readChunk', params: Record<string, unknown>) =>
    limiter.run(
      () =>
        transport(address, method, {
          worktree: address.worktree,
          relativePath: address.relativePath,
          ...params
        }),
      signal
    )
  const readBlock = async (offset: number, size: number): Promise<Buffer> => {
    const wanted = Math.min(REMOTE_FILE_BLOCK_BYTES, size - offset)
    const chunk = await call('files.readChunk', { offset, length: REMOTE_FILE_BLOCK_BYTES })
    if (!isChunk(chunk)) {
      throw new Error('The host returned an invalid file chunk.')
    }
    const bytes = Buffer.from(chunk.contentBase64, 'base64')
    if (bytes.length !== chunk.bytesRead || bytes.length !== wanted) {
      throw new Error(REMOTE_FILE_CHANGED_MESSAGE)
    }
    return bytes
  }
  const stat = async (): Promise<RemoteFileSnapshot> => {
    const snapshot = await call('files.stat', {})
    if (!isSnapshot(snapshot) || snapshot.isDirectory) {
      throw new Error('This is not a regular file on the server.')
    }
    return snapshot
  }

  // Why speculative: with no copy here the first block is needed anyway, and asking with the stat
  // saves a round trip; with a copy the stat alone usually answers. The stat is sent first, and
  // the check after the last block covers any rewrite from then on.
  const known = cache ? await cache.peek(key) : null
  const statted = stat()
  statted.catch(() => {})
  const firstBlock = known
    ? null
    : call('files.readChunk', { offset: 0, length: REMOTE_FILE_BLOCK_BYTES })
  firstBlock?.catch(() => {})
  let snapshot: RemoteFileSnapshot
  try {
    snapshot = await statted
  } catch (error) {
    if (error instanceof RemoteRuntimeCallError && error.code === 'method_not_found') {
      return readWithOnePreview(address, transport, limiter, maxBytes, signal)
    }
    throw error
  }
  const version = versionOf(snapshot)
  if (snapshot.size > maxBytes) {
    throw new RemoteFileTooLargeError(snapshot.size)
  }
  const hit = cache ? await cache.get(key, version) : null
  if (hit) {
    return { bytes: hit.bytes, version, dimensions: hit.dimensions, fromCache: true }
  }
  if (snapshot.size === 0) {
    return { bytes: Buffer.alloc(0), version, dimensions: null, fromCache: false }
  }
  const offsets: number[] = []
  for (let offset = 0; offset < snapshot.size; offset += REMOTE_FILE_BLOCK_BYTES) {
    offsets.push(offset)
  }
  const blocks = await Promise.all(
    offsets.map(async (offset) => {
      if (offset === 0 && firstBlock) {
        const chunk = await firstBlock
        if (!isChunk(chunk)) {
          throw new Error('The host returned an invalid file chunk.')
        }
        const bytes = Buffer.from(chunk.contentBase64, 'base64')
        if (bytes.length !== Math.min(REMOTE_FILE_BLOCK_BYTES, snapshot.size)) {
          throw new Error(REMOTE_FILE_CHANGED_MESSAGE)
        }
        return bytes
      }
      return readBlock(offset, snapshot.size)
    })
  )
  const bytes = Buffer.concat(blocks, snapshot.size)
  const keep = async (): Promise<boolean> => {
    // Why: blocks are separate reads, so a rewrite between them splices two versions; only a file
    // unchanged from first block to last is kept (one block is one read and needs no check).
    if (offsets.length > 1) {
      const after = await stat().catch(() => null)
      if (!after || after.size !== snapshot.size || after.mtime !== snapshot.mtime) {
        return false
      }
    }
    await cache?.put(key, version, bytes)
    return true
  }
  if (verifyBeforeReturn) {
    if (!(await keep())) {
      throw new Error(REMOTE_FILE_CHANGED_MESSAGE)
    }
  } else {
    void keep()
  }
  return { bytes, version, dimensions: null, fromCache: false }
}

/** A host from before `files.stat`: its one-reply preview (images and PDFs up to about 3 MB). */
async function readWithOnePreview(
  address: RemoteMediaAddress,
  transport: RemoteMediaTransport,
  limiter: RemoteMediaReadLimiter,
  maxBytes: number,
  signal: AbortSignal | undefined
): Promise<RemoteFileRead> {
  const preview = await limiter.run(
    () =>
      transport(address, 'files.readPreview', {
        worktree: address.worktree,
        relativePath: address.relativePath
      }),
    signal
  )
  const answer = typeof preview === 'object' && preview !== null ? preview : null
  const content = answer && 'content' in answer ? answer.content : null
  const isBinary = answer && 'isBinary' in answer ? answer.isBinary : null
  if (typeof content !== 'string' || isBinary !== true) {
    throw new Error('Update the server to open this file here.')
  }
  const bytes = Buffer.from(content, 'base64')
  if (bytes.length > maxBytes) {
    throw new RemoteFileTooLargeError(bytes.length)
  }
  // Why mtime 0: no version to key a copy on, so nothing is cached for such a host.
  return { bytes, version: { size: bytes.length, mtime: 0 }, dimensions: null, fromCache: false }
}

/** Test seam: forgets reads still in flight. */
export function resetRemoteFileReadsForTests(): void {
  inFlight.clear()
}
