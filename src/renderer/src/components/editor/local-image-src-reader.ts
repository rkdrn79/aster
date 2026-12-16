import type { LocalFileAccess } from '../../../../shared/local-file-access'
import type { RuntimeFilePreviewResult } from '../../../../shared/runtime-types'
import type { RuntimeFileOperationArgs } from '@/runtime/runtime-file-client-types'
import { readRuntimeFilePreview } from '@/runtime/runtime-file-read-client'
import { getRemoteFileArgs } from '@/runtime/runtime-file-routing'
import { pinRemoteFileAddress } from '@/runtime/runtime-paged-file-read'
import { requestRemoteImageUrl } from '@/runtime/runtime-media-url'
import { mediaFileType } from '../../../../shared/media-file-extensions'

type ImageRuntimeContext = Omit<RuntimeFileOperationArgs, 'connectionId'> & {
  connectionId?: string | null
}

/** A picture to show: its bytes as base64, or (a paired server's) a URL main reads and caches. */
export type LocalImagePreview = RuntimeFilePreviewResult & { mediaUrl?: string }

/**
 * A paired server's raster image as a URL main reads whole (in parallel blocks, from this Mac's
 * cache while unchanged) and the browser decodes off the page's thread; base64 never crosses IPC.
 * Null when the image is not on a paired server, not a raster image, or the window has no route.
 */
function remoteImagePreview(
  absolutePath: string,
  connectionId: string | null | undefined,
  runtimeContext: ImageRuntimeContext
): Promise<LocalImagePreview | null> | null {
  if (mediaFileType(absolutePath)?.kind !== 'image') {
    return null
  }
  const remote = getRemoteFileArgs(
    { ...runtimeContext, connectionId: runtimeContext.connectionId ?? connectionId ?? undefined },
    absolutePath
  )
  // Why checked here: without the route (the web client, an older preload) the bytes are read at
  // once, as before, instead of after a refused request.
  if (!remote || !('api' in window) || !window.api.mediaPreview?.remoteImageUrl) {
    return null
  }
  return requestRemoteImageUrl(
    pinRemoteFileAddress({
      target: remote.target,
      worktree: remote.worktreeSelector,
      relativePath: remote.relativePath
    })
  ).then(
    (granted) =>
      granted
        ? {
            content: '',
            isBinary: true,
            isImage: true,
            mimeType: granted.mimeType,
            mediaUrl: granted.url
          }
        : null,
    () => null
  )
}

export function readLocalImagePreview(
  absolutePath: string,
  connectionId?: string | null,
  runtimeContext?: ImageRuntimeContext,
  access?: LocalFileAccess
): Promise<LocalImagePreview> {
  try {
    if (!runtimeContext) {
      return window.api.fs.readFile({
        filePath: absolutePath,
        connectionId: connectionId ?? undefined,
        ...(access && !connectionId ? { access } : {})
      })
    }
    const readBytes = (): Promise<LocalImagePreview> =>
      readRuntimeFilePreview(
        {
          ...runtimeContext,
          connectionId: runtimeContext.connectionId ?? connectionId ?? undefined
        },
        absolutePath,
        access
      )
    const remote = remoteImagePreview(absolutePath, connectionId, runtimeContext)
    return remote ? remote.then((preview) => preview ?? readBytes()) : readBytes()
  } catch (error) {
    return Promise.reject(error)
  }
}
