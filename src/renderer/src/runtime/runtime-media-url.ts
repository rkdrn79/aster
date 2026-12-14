import { mediaFileType } from '../../../shared/media-file-extensions'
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
