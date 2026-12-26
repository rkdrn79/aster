import type { DocPreviewProgressListener } from './doc-preview-load-progress'

/** One range of a file, with what identifies the file it was cut from. */
export type DocPreviewStreamChunk = {
  bytes: Buffer
  size: number
  mtimeMs: number
  ctimeMs: number
  eof: boolean
  mimeType?: string
}

/** Holds a server's reads to a few at a time, across every preview reading from it. */
export type DocPreviewStreamLimiter = {
  run: <T>(task: () => Promise<T>) => Promise<T>
}

export type DocPreviewStreamResult =
  | { kind: 'ok'; bytes: Buffer; mimeType?: string }
  | { kind: 'too-large'; size: number }
  /** The first range showed a file the preview does not serve (binary of no known type). */
  | { kind: 'refused' }

export class DocPreviewFileChangedError extends Error {
  constructor() {
    super('The file changed on the server while it was loading.')
    this.name = 'DocPreviewFileChangedError'
  }
}

export type DocPreviewStreamOptions = {
  readChunk: (offset: number, length: number) => Promise<DocPreviewStreamChunk>
  chunkBytes: number
  maxBytes: number
  /** Ranges this one file keeps in flight; the limiter caps the server as a whole. */
  concurrency: number
  limiter: DocPreviewStreamLimiter
  onProgress?: DocPreviewProgressListener
  refuse?: (first: DocPreviewStreamChunk) => boolean
}

function sameFile(first: DocPreviewStreamChunk, chunk: DocPreviewStreamChunk): boolean {
  return (
    chunk.size === first.size && chunk.mtimeMs === first.mtimeMs && chunk.ctimeMs === first.ctimeMs
  )
}

/**
 * A whole file read as ranges, a few in flight. The first range comes alone: it carries the
 * file's size, so a small file costs one round trip and one past the cap costs no more. Every
 * later range must come from the same version of the file, or two versions would be spliced.
 */
export async function streamDocPreviewFile(
  options: DocPreviewStreamOptions
): Promise<DocPreviewStreamResult> {
  const { readChunk, chunkBytes, maxBytes, limiter, onProgress } = options
  const first = await limiter.run(() => readChunk(0, chunkBytes))
  if (first.size > maxBytes) {
    return { kind: 'too-large', size: first.size }
  }
  if (options.refuse?.(first)) {
    return { kind: 'refused' }
  }
  const mimeType = first.mimeType
  if (first.bytes.length >= first.size) {
    if (first.bytes.length !== first.size || !first.eof) {
      throw new DocPreviewFileChangedError()
    }
    onProgress?.(first.size, first.size)
    return { kind: 'ok', bytes: first.bytes, ...(mimeType ? { mimeType } : {}) }
  }
  if (first.bytes.length !== chunkBytes) {
    throw new DocPreviewFileChangedError()
  }
  const size = first.size
  const bytes = Buffer.allocUnsafe(size)
  first.bytes.copy(bytes, 0)
  let loaded = first.bytes.length
  onProgress?.(loaded, size)

  let next = chunkBytes
  let failed = false
  const worker = async (): Promise<void> => {
    while (!failed && next < size) {
      const offset = next
      next += chunkBytes
      const chunk = await limiter.run(() => readChunk(offset, chunkBytes))
      const wanted = Math.min(chunkBytes, size - offset)
      const last = offset + wanted >= size
      if (!sameFile(first, chunk) || chunk.bytes.length !== wanted || (last && !chunk.eof)) {
        throw new DocPreviewFileChangedError()
      }
      chunk.bytes.copy(bytes, offset)
      loaded += wanted
      onProgress?.(loaded, size)
    }
  }
  const workers = Array.from({ length: Math.max(1, options.concurrency) }, () =>
    worker().catch((error: unknown) => {
      // Why: the other workers stop asking at once; one failed range already fails the file.
      failed = true
      throw error
    })
  )
  await Promise.all(workers)
  return { kind: 'ok', bytes, ...(mimeType ? { mimeType } : {}) }
}
