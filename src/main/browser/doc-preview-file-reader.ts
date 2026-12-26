import { extname } from 'node:path'
import type { DocPreviewFileFailureReason } from '../../shared/doc-preview-scheme'
import { FONT_FILE_MIME_TYPES } from '../../shared/font-file-extensions'
import { PRODUCT_NAME } from '../../shared/product-brand'
import { SSH_HOST_NOT_SERVED_MESSAGE } from '../providers/ssh-host-not-served-error'
import {
  resolveDocPreviewAuthorityPaths,
  resolveDocPreviewCandidatePath,
  resolveDocPreviewTargetPath,
  toRuntimeWorktreeRelativeDirectoryPath,
  toRuntimeWorktreeRelativePath,
  type DocPreviewGrant
} from './doc-preview-grant-registry'
import {
  DocPreviewFileTooLargeError,
  readAuthorizedDocPreviewFile
} from '../../shared/doc-preview-file-access'
import {
  docPreviewByteLimit,
  DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES
} from '../../shared/doc-preview-limits'
import type { DocPreviewProgressListener } from './doc-preview-load-progress'
import { readRuntimeDocPreview, type RuntimeDocPreviewRead } from './doc-preview-runtime-reader'

/** Older hosts may refuse a binary format, so report the file type they cannot send. */
const UNSERVABLE_ASSET_PREVIEW_MESSAGE = 'This workspace cannot send this file type to a preview.'

/** `files.read` clamps text at the host's cap and reports it; serving the clamped bytes would
 *  render a silently half-finished document. */
const TRUNCATED_PREVIEW_MESSAGE = 'This document is too large for the server to send in full.'

const TOO_LARGE_MESSAGE = 'This file is larger than a preview loads.'

const SERVER_OUTDATED_MESSAGE = `This server runs an older ${PRODUCT_NAME} that cannot send large files to a preview.`

export type DocPreviewReadOutcome =
  | { ok: true; bytes: Buffer; contentType: string }
  | {
      ok: false
      status: number
      reason: DocPreviewFileFailureReason
      message: string
      /** For 'too-large': what the file weighs and the cap it passed. */
      sizeBytes?: number
      limitBytes?: number
    }

export type DocPreviewReadOptions = {
  onProgress?: DocPreviewProgressListener
}

function tooLargeOutcome(sizeBytes: number, limitBytes: number): DocPreviewReadOutcome {
  return {
    ok: false,
    status: 413,
    reason: 'too-large',
    message: TOO_LARGE_MESSAGE,
    sizeBytes,
    limitBytes
  }
}

/** The cap for this file of this grant: "Open anyway" lifts the entry document's, to a ceiling. */
export function docPreviewReadLimit(grant: DocPreviewGrant, relativePath: string): number {
  const isEntry = relativePath === grant.entryRelativePath
  return isEntry && grant.oversizeEntryAllowed === true
    ? DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES
    : docPreviewByteLimit(relativePath, isEntry)
}

const DOC_PREVIEW_CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.csv': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  ...FONT_FILE_MIME_TYPES
}

export function docPreviewContentType(relativePath: string): string {
  return (
    DOC_PREVIEW_CONTENT_TYPES[extname(relativePath).toLowerCase()] ?? 'application/octet-stream'
  )
}

type PreviewFileBytes = {
  content: string
  isBinary: boolean
  truncated?: boolean
  /** Set by every owner that agreed to serve the bytes, so it also survives a 0-byte file. */
  mimeType?: string
}

function toOutcome(source: PreviewFileBytes, contentType: string): DocPreviewReadOutcome {
  if (source.truncated) {
    return { ok: false, status: 413, reason: 'too-large', message: TRUNCATED_PREVIEW_MESSAGE }
  }
  if (!source.isBinary) {
    return { ok: true, bytes: Buffer.from(source.content, 'utf8'), contentType }
  }
  if (source.content) {
    return { ok: true, bytes: Buffer.from(source.content, 'base64'), contentType }
  }
  // Why: an empty binary body is two different answers. A host that still named the file's type
  // read a 0-byte file, and 0 bytes is what it should serve; a host that named no type declined
  // the format outright and has nothing to send.
  return source.mimeType
    ? { ok: true, bytes: Buffer.alloc(0), contentType }
    : {
        ok: false,
        status: 415,
        reason: 'unsupported-asset',
        message: UNSERVABLE_ASSET_PREVIEW_MESSAGE
      }
}

/** A paired server's answer, as the bytes and status the guest gets. */
function runtimeOutcome(
  read: RuntimeDocPreviewRead,
  contentType: string,
  limitBytes: number
): DocPreviewReadOutcome {
  switch (read.kind) {
    case 'bytes':
      return { ok: true, bytes: read.bytes, contentType }
    case 'legacy':
      return toOutcome(read.file, contentType)
    case 'too-large':
      return tooLargeOutcome(read.size, limitBytes)
    case 'refused':
      return toOutcome({ content: '', isBinary: true }, contentType)
    case 'server-outdated':
      return { ok: false, status: 413, reason: 'server-outdated', message: SERVER_OUTDATED_MESSAGE }
  }
}

function notFoundOutcome(message = 'Not found'): DocPreviewReadOutcome {
  return { ok: false, status: 404, reason: 'unreadable', message }
}

/**
 * A document on this computer: the same canonical, symlink-proof authorization a paired host runs,
 * here on this machine's disk. Why no error text in the body: the guest renders it, and a local
 * errno message names absolute paths the document has no business learning.
 */
async function readLocalDocPreviewFile(
  grant: DocPreviewGrant,
  absolutePath: string,
  contentType: string,
  limitBytes: number,
  onProgress: DocPreviewProgressListener | undefined
): Promise<DocPreviewReadOutcome> {
  const authority = resolveDocPreviewAuthorityPaths(grant)
  if (!authority.entryPath) {
    return notFoundOutcome()
  }
  try {
    const file = await readAuthorizedDocPreviewFile({
      boundaryPath: grant.requestBase,
      entryPath: authority.entryPath,
      implicitRootPath: authority.implicitRootPath,
      authorizedRootPaths: authority.authorizedRootPaths,
      targetPath: absolutePath,
      maxTextBytes: limitBytes,
      maxBinaryBytes: limitBytes
    })
    const outcome = toOutcome(file, contentType)
    // Why after the read: this disk answers at once, but the page can take a while to paint a
    // large document, and the shell shows what it weighs meanwhile.
    if (outcome.ok) {
      onProgress?.(outcome.bytes.length, outcome.bytes.length)
    }
    return outcome
  } catch (error) {
    return error instanceof DocPreviewFileTooLargeError
      ? tooLargeOutcome(error.size, limitBytes)
      : notFoundOutcome()
  }
}

/** Reads one in-grant path over the same channel the editor uses for that owner. */
export async function readDocPreviewFile(
  grant: DocPreviewGrant,
  relativePath: string,
  options: DocPreviewReadOptions = {}
): Promise<DocPreviewReadOutcome> {
  const candidatePath = resolveDocPreviewCandidatePath(grant, relativePath)
  if (!candidatePath) {
    return notFoundOutcome()
  }
  const absolutePath = resolveDocPreviewTargetPath(grant, relativePath)
  if (!absolutePath) {
    return {
      ok: false,
      status: 403,
      reason: 'authorization-required',
      message: 'This file needs permission before the preview can read it.'
    }
  }
  const contentType = docPreviewContentType(relativePath)
  const limitBytes = docPreviewReadLimit(grant, relativePath)
  if (grant.owner.kind === 'local') {
    return readLocalDocPreviewFile(grant, absolutePath, contentType, limitBytes, options.onProgress)
  }
  try {
    if (grant.owner.kind === 'ssh') {
      return notFoundOutcome(SSH_HOST_NOT_SERVED_MESSAGE)
    }
    const runtimeOwner = grant.owner
    const worktreeRelativePath = toRuntimeWorktreeRelativePath(
      runtimeOwner.worktreeRoot,
      absolutePath
    )
    const authority = resolveDocPreviewAuthorityPaths(grant)
    const entryRelativePath = authority.entryPath
      ? toRuntimeWorktreeRelativePath(runtimeOwner.worktreeRoot, authority.entryPath)
      : null
    const implicitRootRelativePath = authority.implicitRootPath
      ? toRuntimeWorktreeRelativeDirectoryPath(
          runtimeOwner.worktreeRoot,
          authority.implicitRootPath
        )
      : null
    const authorizedRootRelativePaths = authority.authorizedRootPaths
      .map((root) => toRuntimeWorktreeRelativeDirectoryPath(runtimeOwner.worktreeRoot, root))
      .filter((root): root is string => root !== null)
    if (!worktreeRelativePath || !entryRelativePath) {
      // Why: files.read is worktree-scoped, so a doc outside the worktree has no client-side channel.
      return notFoundOutcome()
    }
    const read = await readRuntimeDocPreview(
      {
        environmentId: runtimeOwner.environmentId,
        worktree: runtimeOwner.worktreeSelector,
        relativePath: worktreeRelativePath,
        entryRelativePath,
        implicitRootRelativePath,
        authorizedRootRelativePaths
      },
      { maxBytes: limitBytes, onProgress: options.onProgress }
    )
    return runtimeOutcome(read, contentType, limitBytes)
  } catch (error) {
    return notFoundOutcome(error instanceof Error ? error.message : undefined)
  }
}
