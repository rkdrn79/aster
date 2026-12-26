import { isBinaryBuffer } from '../../shared/binary-buffer'
import { DOC_PREVIEW_CHUNK_BYTES } from '../../shared/doc-preview-limits'
import { PRODUCT_NAME } from '../../shared/product-brand'
import { callRuntimeEnvironment } from '../ipc/runtime-environments/runtime-environment-transport-routing'
import { createRemoteMediaReadLimiter } from '../media/remote-media-reader'
import { getCanonicalUserDataPath } from '../persistence'
import {
  DocPreviewFileChangedError,
  streamDocPreviewFile,
  type DocPreviewStreamChunk,
  type DocPreviewStreamLimiter
} from './doc-preview-chunk-stream'
import type { DocPreviewProgressListener } from './doc-preview-load-progress'

const DOC_PREVIEW_READ_TIMEOUT_MS = 15_000
const DOC_PREVIEW_CHUNK_TIMEOUT_MS = 60_000
/**
 * Why 3 per server, shared by every preview of it: the server's call queue runs 8 foreground
 * calls at once, and the editor's own block reads take up to 6 of them. A large report must load
 * steadily without leaving file trees, chats and terminals on that server waiting behind it.
 */
export const DOC_PREVIEW_CHUNK_READS_PER_SERVER = 3

/** Previews fail closed on a host without scoped reads. */
const RUNTIME_DOC_PREVIEW_UPDATE_REQUIRED_MESSAGE = `Secure document previews require a newer ${PRODUCT_NAME} on the paired machine. Update it and try again.`

/** One preview file on a paired server, with the grant's authority as the server checks it. */
export type RuntimeDocPreviewAddress = {
  environmentId: string
  worktree: string
  relativePath: string
  entryRelativePath: string
  implicitRootRelativePath: string | null
  authorizedRootRelativePaths: string[]
}

/** What a host from before ranged reads answers in one reply. */
export type LegacyDocPreviewFile = {
  content: string
  isBinary: boolean
  mimeType?: string
}

export type RuntimeDocPreviewRead =
  | { kind: 'bytes'; bytes: Buffer; mimeType?: string }
  | { kind: 'legacy'; file: LegacyDocPreviewFile }
  | { kind: 'too-large'; size: number }
  | { kind: 'refused' }
  /** An older server, and a file past what it sends in one reply. */
  | { kind: 'server-outdated' }

class RuntimeDocPreviewCallError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'RuntimeDocPreviewCallError'
  }
}

const limiters = new Map<string, DocPreviewStreamLimiter>()

function serverLimiter(environmentId: string): DocPreviewStreamLimiter {
  let limiter = limiters.get(environmentId)
  if (!limiter) {
    limiter = createRemoteMediaReadLimiter(DOC_PREVIEW_CHUNK_READS_PER_SERVER, 4_096)
    limiters.set(environmentId, limiter)
  }
  return limiter
}

async function call(
  address: RuntimeDocPreviewAddress,
  method: 'files.readDocPreview' | 'files.readDocPreviewChunk',
  extra: Record<string, number>,
  timeoutMs: number
): Promise<unknown> {
  const { environmentId, ...params } = address
  const response = await callRuntimeEnvironment(
    getCanonicalUserDataPath(),
    environmentId,
    method,
    { ...params, ...extra },
    timeoutMs
  )
  if (!response.ok) {
    throw new RuntimeDocPreviewCallError(response.error.code, response.error.message)
  }
  return response.result
}

function field(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, name) : undefined
}

function toStreamChunk(result: unknown): DocPreviewStreamChunk {
  const contentBase64 = field(result, 'contentBase64')
  const size = field(result, 'size')
  const mtimeMs = field(result, 'mtimeMs')
  const ctimeMs = field(result, 'ctimeMs')
  const mimeType = field(result, 'mimeType')
  if (
    typeof contentBase64 !== 'string' ||
    typeof size !== 'number' ||
    !Number.isSafeInteger(size) ||
    typeof mtimeMs !== 'number' ||
    typeof ctimeMs !== 'number'
  ) {
    throw new Error('The server returned an invalid preview chunk.')
  }
  const bytes = Buffer.from(contentBase64, 'base64')
  if (bytes.length !== field(result, 'bytesRead')) {
    throw new Error('The server returned an invalid preview chunk.')
  }
  return {
    bytes,
    size,
    mtimeMs,
    ctimeMs,
    eof: field(result, 'eof') === true,
    ...(typeof mimeType === 'string' ? { mimeType } : {})
  }
}

function toLegacyFile(result: unknown): LegacyDocPreviewFile {
  const content = field(result, 'content')
  const isBinary = field(result, 'isBinary')
  const mimeType = field(result, 'mimeType')
  if (typeof content !== 'string' || typeof isBinary !== 'boolean') {
    throw new Error('The server returned an invalid preview.')
  }
  return { content, isBinary, ...(typeof mimeType === 'string' && mimeType ? { mimeType } : {}) }
}

async function readLegacy(address: RuntimeDocPreviewAddress): Promise<RuntimeDocPreviewRead> {
  try {
    const preview = await call(address, 'files.readDocPreview', {}, DOC_PREVIEW_READ_TIMEOUT_MS)
    return { kind: 'legacy', file: toLegacyFile(preview) }
  } catch (error) {
    if (!(error instanceof RuntimeDocPreviewCallError)) {
      throw error
    }
    if (error.message === 'file_too_large') {
      return { kind: 'server-outdated' }
    }
    // Why the rewrite: fail-closed on an old host is deliberate, so tell the reader what to do —
    // the raw method_not_found wording reads as a broken preview, not an out-of-date machine.
    throw new Error(
      error.code === 'method_not_found'
        ? RUNTIME_DOC_PREVIEW_UPDATE_REQUIRED_MESSAGE
        : error.message
    )
  }
}

/**
 * A preview file on a paired server, read in ranges a few at a time so a large report never
 * crosses the link as one reply. A server from before ranged reads gets the one-reply read it
 * understands, and a file past what that reply carries is reported as the server being old.
 */
export async function readRuntimeDocPreview(
  address: RuntimeDocPreviewAddress,
  options: { maxBytes: number; onProgress?: DocPreviewProgressListener }
): Promise<RuntimeDocPreviewRead> {
  const stream = (): ReturnType<typeof streamDocPreviewFile> =>
    streamDocPreviewFile({
      readChunk: async (offset, length) =>
        toStreamChunk(
          await call(
            address,
            'files.readDocPreviewChunk',
            { offset, length },
            DOC_PREVIEW_CHUNK_TIMEOUT_MS
          )
        ),
      chunkBytes: DOC_PREVIEW_CHUNK_BYTES,
      maxBytes: options.maxBytes,
      concurrency: DOC_PREVIEW_CHUNK_READS_PER_SERVER,
      limiter: serverLimiter(address.environmentId),
      onProgress: options.onProgress,
      refuse: (first) => !first.mimeType && isBinaryBuffer(first.bytes)
    })
  try {
    let result: Awaited<ReturnType<typeof streamDocPreviewFile>>
    try {
      result = await stream()
    } catch (error) {
      // Why one retry: a report rewritten while it loaded is usually whole a moment later.
      if (!(error instanceof DocPreviewFileChangedError)) {
        throw error
      }
      result = await stream()
    }
    return result.kind === 'ok'
      ? {
          kind: 'bytes',
          bytes: result.bytes,
          ...(result.mimeType ? { mimeType: result.mimeType } : {})
        }
      : result
  } catch (error) {
    if (error instanceof RuntimeDocPreviewCallError && error.code === 'method_not_found') {
      return readLegacy(address)
    }
    if (error instanceof RuntimeDocPreviewCallError) {
      throw new Error(error.message)
    }
    throw error
  }
}

/** Test seam: forgets the per-server read windows. */
export function resetDocPreviewRuntimeReadersForTests(): void {
  limiters.clear()
}
