import { constants, type Stats } from 'node:fs'
import { open, realpath, stat, type FileHandle } from 'node:fs/promises'
import { extname } from 'node:path'
import { isBinaryBuffer } from './binary-buffer'
import { isPathInsideOrEqual } from './cross-platform-path'
import { IMAGE_FILE_MIME_TYPES } from './image-file-extensions'
import { FONT_FILE_MIME_TYPES } from './font-file-extensions'
import {
  DOC_PREVIEW_CHUNK_MAX_BYTES,
  DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES
} from './doc-preview-limits'
import {
  NodeFileReadTooLargeError,
  readNodeFileHandleWithinLimit
} from './node-bounded-file-reader'

export const DOC_PREVIEW_PATH_AUTHORIZATION_ERROR = 'doc_preview_path_unauthorized'

/** Where a preview may read: the paths the grant names, canonicalized on the file's own host. */
export type DocPreviewFileAuthority = {
  boundaryPath: string
  entryPath: string
  implicitRootPath: string | null
  authorizedRootPaths: string[]
  targetPath: string
}

export type DocPreviewFileAccessRequest = DocPreviewFileAuthority & {
  maxTextBytes: number
  maxBinaryBytes: number
}

export type DocPreviewFileAccessResult = {
  content: string
  isBinary: boolean
  mimeType?: string
}

/** One range of an authorized file, with what identifies the file it was cut from. */
export type DocPreviewFileChunk = {
  bytes: Buffer
  size: number
  mtimeMs: number
  ctimeMs: number
  eof: boolean
  /** Set for the binary formats a preview serves as bytes; text is typed by its extension. */
  mimeType?: string
}

/** Keeps the `file_too_large` wording older desktops match on, and adds the file's size. */
export class DocPreviewFileTooLargeError extends Error {
  constructor(readonly size: number) {
    super('file_too_large')
    this.name = 'DocPreviewFileTooLargeError'
  }
}

const DOC_PREVIEW_BINARY_MIME_TYPES: Record<string, string> = {
  ...IMAGE_FILE_MIME_TYPES,
  ...FONT_FILE_MIME_TYPES,
  '.pdf': 'application/pdf'
}
const OPEN_NOFOLLOW = typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0
// Why: opening a writer-less FIFO blocks before the regular-file check can refuse it, pinning a
// threadpool slot for good; non-blocking open returns at once and does not change regular-file reads.
const OPEN_NONBLOCK = typeof constants.O_NONBLOCK === 'number' ? constants.O_NONBLOCK : 0

function authorizationError(): Error {
  return new Error(DOC_PREVIEW_PATH_AUTHORIZATION_ERROR)
}

function clampReadLimit(requested: number, maximum: number): number {
  if (!Number.isSafeInteger(requested) || requested < 0) {
    throw new RangeError('Document preview read limit must be a non-negative safe integer')
  }
  return Math.min(requested, maximum)
}

function sameFileIdentity(opened: Stats, current: Stats): boolean {
  return opened.dev === current.dev && opened.ino === current.ino
}

async function openAuthorizedDocPreviewTarget(
  request: DocPreviewFileAuthority
): Promise<{ handle: FileHandle; canonicalTarget: string }> {
  const [canonicalBoundary, canonicalEntry, canonicalTarget, canonicalImplicitRoot] =
    await Promise.all([
      realpath(request.boundaryPath),
      realpath(request.entryPath),
      realpath(request.targetPath),
      request.implicitRootPath === null ? Promise.resolve(null) : realpath(request.implicitRootPath)
    ])
  const canonicalAuthorizedRoots = await Promise.all(
    request.authorizedRootPaths.map((root) => realpath(root))
  )

  const entryAuthorized =
    isPathInsideOrEqual(canonicalBoundary, canonicalEntry) && canonicalTarget === canonicalEntry
  const implicitRootAuthorized =
    canonicalImplicitRoot !== null &&
    canonicalImplicitRoot !== canonicalBoundary &&
    isPathInsideOrEqual(canonicalBoundary, canonicalImplicitRoot) &&
    isPathInsideOrEqual(canonicalImplicitRoot, canonicalTarget)
  const explicitRootAuthorized = canonicalAuthorizedRoots.some(
    (root) =>
      isPathInsideOrEqual(canonicalBoundary, root) && isPathInsideOrEqual(root, canonicalTarget)
  )
  if (
    !isPathInsideOrEqual(canonicalBoundary, canonicalTarget) ||
    (!entryAuthorized && !implicitRootAuthorized && !explicitRootAuthorized)
  ) {
    throw authorizationError()
  }

  const handle = await open(canonicalTarget, constants.O_RDONLY | OPEN_NOFOLLOW | OPEN_NONBLOCK)
  try {
    const [openedStats, currentCanonicalTarget, currentTargetStats] = await Promise.all([
      handle.stat(),
      realpath(canonicalTarget),
      stat(canonicalTarget)
    ])
    if (
      !openedStats.isFile() ||
      currentCanonicalTarget !== canonicalTarget ||
      !sameFileIdentity(openedStats, currentTargetStats)
    ) {
      throw authorizationError()
    }
    return { handle, canonicalTarget }
  } catch (error) {
    await handle.close()
    throw error
  }
}

/** Canonicalizes, authorizes, opens, and reads on the filesystem's execution host. */
export async function readAuthorizedDocPreviewFile(
  request: DocPreviewFileAccessRequest
): Promise<DocPreviewFileAccessResult> {
  const { handle, canonicalTarget } = await openAuthorizedDocPreviewTarget(request)
  try {
    const mimeType = DOC_PREVIEW_BINARY_MIME_TYPES[extname(canonicalTarget).toLowerCase()]
    const { buffer } = await readNodeFileHandleWithinLimit(
      handle,
      mimeType
        ? clampReadLimit(request.maxBinaryBytes, DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES)
        : clampReadLimit(request.maxTextBytes, DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES)
    )
    if (mimeType) {
      return { content: buffer.toString('base64'), isBinary: true, mimeType }
    }
    return isBinaryBuffer(buffer)
      ? { content: '', isBinary: true }
      : { content: buffer.toString('utf8'), isBinary: false }
  } catch (error) {
    if (error instanceof NodeFileReadTooLargeError) {
      throw new DocPreviewFileTooLargeError(error.observedBytes)
    }
    throw error
  } finally {
    await handle.close()
  }
}

export type DocPreviewFileRangeRequest = DocPreviewFileAuthority & {
  offset: number
  length: number
}

/**
 * One range of an authorized file, behind the same canonical, symlink-proof check as a whole read.
 * Why ranges: a 100 MB report must not cross the link as one reply, so the desktop asks for it in
 * pieces and decides its own cap from `size`.
 */
export async function readAuthorizedDocPreviewChunk(
  request: DocPreviewFileRangeRequest
): Promise<DocPreviewFileChunk> {
  const { offset, length } = request
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError('Document preview read offset must be a non-negative safe integer')
  }
  if (!Number.isSafeInteger(length) || length < 0 || length > DOC_PREVIEW_CHUNK_MAX_BYTES) {
    throw new RangeError('Document preview read length is out of range')
  }
  const { handle, canonicalTarget } = await openAuthorizedDocPreviewTarget(request)
  try {
    const stats = await handle.stat()
    const wanted = Math.max(0, Math.min(length, stats.size - offset))
    const buffer = Buffer.alloc(wanted)
    let filled = 0
    while (filled < wanted) {
      const { bytesRead } = await handle.read(buffer, filled, wanted - filled, offset + filled)
      if (bytesRead === 0) {
        break
      }
      filled += bytesRead
    }
    const mimeType = DOC_PREVIEW_BINARY_MIME_TYPES[extname(canonicalTarget).toLowerCase()]
    return {
      bytes: buffer.subarray(0, filled),
      size: stats.size,
      mtimeMs: stats.mtimeMs,
      ctimeMs: stats.ctimeMs,
      eof: offset + filled >= stats.size,
      ...(mimeType ? { mimeType } : {})
    }
  } finally {
    await handle.close()
  }
}
