// How Figures, plots and Runs read pictures and large files of a project: on a paired server
// through main (parallel blocks, cached on this Mac, decoded by the browser), else as before.
import { buildWorkspaceFileContext } from '@/lib/workspace-file-host-routing'
import { requestRemoteImageUrl, type RuntimeImageUrl } from '@/runtime/runtime-media-url'
import { pinRemoteFileAddress } from '@/runtime/runtime-paged-file-read'
import { getRemoteFileArgs } from '@/runtime/runtime-file-routing'
import {
  base64ToBytes,
  projectAbsolutePath,
  readProjectFile,
  readProjectText,
  type ProjectFileOwner
} from './research-project-files'

/** The file on its paired server, pinned to the current pairing; null on this Mac or over SSH. */
export function pairedServerAddress(owner: ProjectFileOwner, relativePath: string) {
  const remote = getRemoteFileArgs(
    buildWorkspaceFileContext(owner.workspaceId, owner.workspacePath),
    projectAbsolutePath(owner, relativePath)
  )
  return remote
    ? pinRemoteFileAddress({
        target: remote.target,
        worktree: remote.worktreeSelector,
        relativePath: remote.relativePath
      })
    : null
}

/** A listing's `size:mtime` as the version main's cache keys a copy by. */
function signatureVersion(signature: string | undefined): { size: number; mtime: number } | null {
  const [size, mtime] = (signature ?? '').split(':').map(Number)
  return Number.isSafeInteger(size) && size >= 0 && Number.isFinite(mtime) && mtime >= 0
    ? { size, mtime }
    : null
}

/**
 * A picture of a project on a paired server as a URL main reads whole and keeps on this Mac, so
 * it decodes off the page's thread and opens again without the link. With the listing's
 * `signature` an unchanged copy answers with no call to the server. Null on this Mac, over SSH,
 * for SVG and PDF, and in windows without the route: the caller reads the file itself.
 */
export async function projectImageUrl(
  owner: ProjectFileOwner,
  relativePath: string,
  signature?: string
): Promise<RuntimeImageUrl | null> {
  const address = pairedServerAddress(owner, relativePath)
  if (!address) {
    return null
  }
  return requestRemoteImageUrl(address, signatureVersion(signature) ?? undefined).catch(() => null)
}

/** A picture to show: main's URL for a paired server, else the file's bytes as a data URL. */
export async function projectImageSrc(
  owner: ProjectFileOwner,
  relativePath: string,
  signature?: string
): Promise<string | null> {
  const granted = await projectImageUrl(owner, relativePath, signature)
  if (granted) {
    return granted.url
  }
  const file = await readProjectFile(owner, relativePath)
  if (!file.isBinary) {
    return relativePath.toLowerCase().endsWith('.svg')
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(file.content)}`
      : null
  }
  return file.mimeType?.startsWith('image/') ? `data:${file.mimeType};base64,${file.content}` : null
}

/** Bytes of a whole project file; a paired server's arrive in parallel blocks and are cached. */
export async function readProjectBytes(
  owner: ProjectFileOwner,
  relativePath: string,
  maxBytes: number
): Promise<Uint8Array> {
  const address = pairedServerAddress(owner, relativePath)
  const read = window.api.mediaPreview?.remoteFileRead
  if (address && read) {
    const result = await read({
      environmentId: address.target.environmentId,
      worktree: address.worktree,
      relativePath: address.relativePath,
      maxBytes,
      ...(address.expectedEnvironmentPairingRevision === undefined
        ? {}
        : { expectedEnvironmentPairingRevision: address.expectedEnvironmentPairingRevision })
    })
    return result.bytes
  }
  const file = await readProjectFile(owner, relativePath)
  return file.isBinary ? base64ToBytes(file.content) : new TextEncoder().encode(file.content)
}

/**
 * Text that may be large (a scene with photos runs to megabytes): from a paired server through
 * main's cached, parallel read, which skips the 512 KB one-reply read a large file always failed.
 */
export async function readProjectLargeText(
  owner: ProjectFileOwner,
  relativePath: string,
  maxBytes = 64 * 1024 * 1024
): Promise<string> {
  if (!pairedServerAddress(owner, relativePath) || !window.api.mediaPreview?.remoteFileRead) {
    return readProjectText(owner, relativePath)
  }
  const bytes = await readProjectBytes(owner, relativePath, maxBytes)
  if (bytes.subarray(0, 8000).includes(0)) {
    throw new Error(`${relativePath} is not a text file.`)
  }
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)
}
