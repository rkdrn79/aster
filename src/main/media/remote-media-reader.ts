import { MAX_FILE_RANGE_READ_BYTES } from '../../shared/file-range-read'
import type { RuntimeFileReadChunkResult } from '../../shared/runtime-types'

/** One file on a paired runtime, as its host's `files.*` methods address it. */
export type RemoteMediaAddress = {
  environmentId: string
  worktree: string
  relativePath: string
  /** The pairing the file was granted under, so a re-pair cannot switch hosts mid-play. */
  expectedEnvironmentPairingRevision?: number
}

/** One host call. Rejects on any failure, including an `ok: false` reply. */
export type RemoteMediaTransport = (
  address: RemoteMediaAddress,
  method: 'files.stat' | 'files.readChunk' | 'files.readPreview',
  params: Record<string, unknown>
) => Promise<unknown>

/** A host's refusal, with its code, so an older host's `method_not_found` can be told apart. */
export class RemoteRuntimeCallError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'RemoteRuntimeCallError'
  }
}

export type RemoteMediaFileSnapshot = { size: number; isDirectory: boolean }

export type RemoteMediaReader = {
  size: number
  read: (offset: number, length: number, signal?: AbortSignal) => Promise<Uint8Array>
  close: () => Promise<void>
}

/** Four reads in flight across every remote video: half of the app's per-host RPC queue, so
 *  playback never starves terminals or file trees on the same host. */
export const MAX_CONCURRENT_REMOTE_MEDIA_READS = 4
/** Waiting reads past this are refused rather than queued without bound. */
const MAX_QUEUED_REMOTE_MEDIA_READS = 64

export class RemoteMediaBusyError extends Error {
  constructor() {
    super('Too many remote media reads are waiting.')
    this.name = 'RemoteMediaBusyError'
  }
}

export type RemoteMediaReadLimiter = {
  run: <T>(task: () => Promise<T>, signal?: AbortSignal) => Promise<T>
}

/** A FIFO gate: at most `limit` tasks run at once; a waiter leaves the queue when its signal aborts. */
export function createRemoteMediaReadLimiter(
  limit = MAX_CONCURRENT_REMOTE_MEDIA_READS,
  maxQueued = MAX_QUEUED_REMOTE_MEDIA_READS
): RemoteMediaReadLimiter {
  let active = 0
  const waiting: { start: () => void; reject: (error: Error) => void }[] = []
  const release = (): void => {
    active -= 1
    const next = waiting.shift()
    if (next) {
      active += 1
      next.start()
    }
  }
  const acquire = (signal?: AbortSignal): Promise<void> => {
    if (signal?.aborted) {
      return Promise.reject(new Error('Media request cancelled'))
    }
    if (active < limit) {
      active += 1
      return Promise.resolve()
    }
    if (waiting.length >= maxQueued) {
      return Promise.reject(new RemoteMediaBusyError())
    }
    return new Promise<void>((resolve, reject) => {
      const entry = {
        start: () => {
          signal?.removeEventListener('abort', onAbort)
          resolve()
        },
        reject
      }
      const onAbort = (): void => {
        const index = waiting.indexOf(entry)
        if (index !== -1) {
          waiting.splice(index, 1)
          reject(new Error('Media request cancelled'))
        }
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      waiting.push(entry)
    })
  }
  return {
    run: async (task, signal) => {
      await acquire(signal)
      try {
        return await task()
      } finally {
        release()
      }
    }
  }
}

/** The one limiter every remote media reader shares. */
export const remoteMediaReadLimiter = createRemoteMediaReadLimiter()

function isFileSnapshot(value: unknown): value is RemoteMediaFileSnapshot {
  return (
    typeof value === 'object' &&
    value !== null &&
    'size' in value &&
    typeof value.size === 'number' &&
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

/**
 * A byte reader over `files.stat` and `files.readChunk`, for the range responder. The size is read
 * once here, so a file that changes mid-play fails the stream rather than splicing two versions.
 */
export async function openRemoteMediaReader(
  address: RemoteMediaAddress,
  transport: RemoteMediaTransport,
  limiter: RemoteMediaReadLimiter = remoteMediaReadLimiter,
  signal?: AbortSignal
): Promise<RemoteMediaReader> {
  const snapshot = await limiter.run(
    () =>
      transport(address, 'files.stat', {
        worktree: address.worktree,
        relativePath: address.relativePath
      }),
    signal
  )
  if (!isFileSnapshot(snapshot) || snapshot.isDirectory || !Number.isSafeInteger(snapshot.size)) {
    throw new Error('Remote media is not a regular file.')
  }
  if (snapshot.size < 0) {
    throw new Error('Invalid media file size')
  }
  return {
    size: snapshot.size,
    read: async (offset, length, readSignal) => {
      // Why: `files.readChunk` refuses anything past its cap, and a clamp reads as EOF.
      const wanted = Math.min(length, MAX_FILE_RANGE_READ_BYTES)
      const chunk = await limiter.run(
        () =>
          transport(address, 'files.readChunk', {
            worktree: address.worktree,
            relativePath: address.relativePath,
            offset,
            length: wanted
          }),
        readSignal
      )
      if (!isChunk(chunk)) {
        throw new Error('The host returned an invalid file chunk.')
      }
      const bytes = Buffer.from(chunk.contentBase64, 'base64')
      if (bytes.length !== chunk.bytesRead || bytes.length > wanted) {
        throw new Error('The host returned an invalid file chunk.')
      }
      return bytes
    },
    close: async () => {}
  }
}
