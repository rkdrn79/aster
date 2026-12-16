import { MEDIA_PREVIEW_SCHEME, mediaFileType } from '../../../shared/media-file-extensions'
import type { RuntimeRemoteFileAddress } from './runtime-file-range-client'

export type RuntimeMediaUrl = { url: string; mimeType: string; size: number }

/**
 * An orca-media URL that plays one video or audio file of a paired runtime. Main streams it by
 * range reads, so nothing is read here; null when the file is not video or audio, or this window's
 * preload predates the grant (the web client has none).
 */
export async function requestRemoteMediaUrl(
  remote: RuntimeRemoteFileAddress
): Promise<RuntimeMediaUrl | null> {
  const kind = mediaFileType(remote.relativePath)?.kind
  const grant = window.api.mediaPreview?.remoteUrl
  if ((kind !== 'video' && kind !== 'audio') || !grant) {
    return null
  }
  const result = await grant({
    environmentId: remote.target.environmentId,
    worktree: remote.worktree,
    relativePath: remote.relativePath,
    ...(remote.expectedEnvironmentPairingRevision === undefined
      ? {}
      : { expectedEnvironmentPairingRevision: remote.expectedEnvironmentPairingRevision })
  })
  return { url: result.mediaUrl, mimeType: result.mimeType, size: result.size }
}

export type RuntimeImageUrl = {
  url: string
  mimeType: string
  /** The picture's size from the last copy on this Mac; null on a first open. */
  dimensions: { width: number; height: number } | null
}

/**
 * An orca-media URL for one PNG, JPEG, GIF or WebP image of a paired runtime. Main reads it whole
 * when the URL loads (in parallel blocks, from this Mac's cache while unchanged) and the browser
 * decodes it; nothing crosses IPC as base64. `version` (size and mtime a listing already holds)
 * lets an unchanged cached copy answer with no call to the host. Null when the file is not a
 * raster image or this window cannot ask (the web client, an older preload).
 */
export async function requestRemoteImageUrl(
  remote: RuntimeRemoteFileAddress,
  version?: { size: number; mtime: number }
): Promise<RuntimeImageUrl | null> {
  const grant = window.api.mediaPreview?.remoteImageUrl
  if (mediaFileType(remote.relativePath)?.kind !== 'image' || !grant) {
    return null
  }
  const result = await grant({
    environmentId: remote.target.environmentId,
    worktree: remote.worktree,
    relativePath: remote.relativePath,
    ...(remote.expectedEnvironmentPairingRevision === undefined
      ? {}
      : { expectedEnvironmentPairingRevision: remote.expectedEnvironmentPairingRevision }),
    ...(version ? { version } : {})
  })
  if (result.dimensions) {
    rememberImageDimensions(result.mediaUrl, result.dimensions)
  }
  return { url: result.mediaUrl, mimeType: result.mimeType, dimensions: result.dimensions }
}

const MAX_KNOWN_DIMENSIONS = 512
const knownDimensions = new Map<string, { width: number; height: number }>()

function rememberImageDimensions(url: string, dimensions: { width: number; height: number }): void {
  knownDimensions.set(url, dimensions)
  if (knownDimensions.size > MAX_KNOWN_DIMENSIONS) {
    const oldest = knownDimensions.keys().next()
    if (!oldest.done) {
      knownDimensions.delete(oldest.value)
    }
  }
}

/** The picture's size behind an image URL, when main had it from a copy here; for placeholders. */
export function knownImageDimensions(
  url: string | null | undefined
): { width: number; height: number } | null {
  return url ? (knownDimensions.get(url) ?? null) : null
}

/**
 * The editor's content for a remote video, audio or raster image: a URL main serves, so the bytes
 * never cross IPC (a picture comes from main's cached read). Null for any other file, or when
 * main refuses the grant; the caller then reads the bytes.
 */
export async function remoteMediaFileContent(remote: RuntimeRemoteFileAddress): Promise<{
  content: string
  isBinary: true
  isImage?: true
  mimeType: string
  mediaUrl: string
} | null> {
  const media = await requestRemoteMediaUrl(remote).catch(() => null)
  if (media) {
    return { content: '', isBinary: true, mimeType: media.mimeType, mediaUrl: media.url }
  }
  const image = await requestRemoteImageUrl(remote).catch(() => null)
  return image
    ? { content: '', isBinary: true, isImage: true, mimeType: image.mimeType, mediaUrl: image.url }
    : null
}

/** Whether `url` is one main issued to this window for a media file. */
export function isGrantedMediaUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && url.startsWith(`${MEDIA_PREVIEW_SCHEME}://`)
}
