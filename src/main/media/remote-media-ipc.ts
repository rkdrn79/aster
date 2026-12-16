import { app, ipcMain } from 'electron'
import { z } from 'zod'
import { isWindowsAbsolutePathLike } from '../../shared/cross-platform-path'
import { mediaFileType } from '../../shared/media-file-extensions'
import { callRuntimeEnvironment } from '../ipc/runtime-environments/runtime-environment-transport-routing'
import {
  isRuntimeEnvironmentManuallyDisconnected,
  RUNTIME_MANUALLY_DISCONNECTED_MESSAGE
} from '../ipc/runtime-environments/runtime-environment-manual-disconnect'
import { grantRemoteMediaPreview } from './media-preview-protocol'
import {
  openRemoteMediaReader,
  RemoteRuntimeCallError,
  type RemoteMediaAddress,
  type RemoteMediaTransport
} from './remote-media-reader'

const REMOTE_MEDIA_CALL_TIMEOUT_MS = 60_000

const remoteMediaRequestSchema = z
  .object({
    environmentId: z.string().min(1).max(256),
    worktree: z.string().min(1).max(512),
    relativePath: z.string().min(1).max(4096),
    expectedEnvironmentPairingRevision: z.number().int().nonnegative().optional()
  })
  .strict()

/** A path inside the worktree: relative, no NUL, no `..` step. The host checks it again per read. */
export function isWorktreeRelativeMediaPath(relativePath: string): boolean {
  if (
    relativePath.includes('\u0000') ||
    relativePath.startsWith('/') ||
    relativePath.startsWith('\\') ||
    isWindowsAbsolutePathLike(relativePath)
  ) {
    return false
  }
  return !relativePath.split(/[\\/]/).includes('..')
}

export type RemoteMediaRequest = RemoteMediaAddress

/** The grant request a renderer sends, or null when it names no video or audio file in a worktree. */
export function parseRemoteMediaRequest(raw: unknown): RemoteMediaRequest | null {
  const parsed = remoteMediaRequestSchema.safeParse(raw)
  if (!parsed.success || !isWorktreeRelativeMediaPath(parsed.data.relativePath)) {
    return null
  }
  const kind = mediaFileType(parsed.data.relativePath)?.kind
  if (kind !== 'video' && kind !== 'audio') {
    return null
  }
  return parsed.data
}

export function runtimeEnvironmentMediaTransport(
  userDataPath: () => string = () => app.getPath('userData')
): RemoteMediaTransport {
  return async (address, method, params) => {
    if (isRuntimeEnvironmentManuallyDisconnected(address.environmentId)) {
      throw new Error(RUNTIME_MANUALLY_DISCONNECTED_MESSAGE)
    }
    const response = await callRuntimeEnvironment(
      userDataPath(),
      address.environmentId,
      method,
      params,
      REMOTE_MEDIA_CALL_TIMEOUT_MS,
      address.expectedEnvironmentPairingRevision
    )
    if (!response.ok) {
      throw new RemoteRuntimeCallError(response.error.code, response.error.message)
    }
    return response.result
  }
}

/**
 * `media:remoteUrl`: an orca-media URL that streams one video or audio file of a paired runtime
 * through its `files.readChunk`. The host still checks the path against the worktree on every read;
 * this side only keeps the grant unguessable, scoped to the file and tied to the renderer.
 */
export function registerRemoteMediaIpcHandlers(
  transport: RemoteMediaTransport = runtimeEnvironmentMediaTransport()
): void {
  ipcMain.handle('media:remoteUrl', async (event, raw: unknown) => {
    const request = parseRemoteMediaRequest(raw)
    if (!request) {
      throw new Error('Only video and audio files inside a workspace can be played.')
    }
    // Why stat now: a missing file or an older host fails here, not as a silent player error.
    const reader = await openRemoteMediaReader(request, transport)
    const granted = grantRemoteMediaPreview(event, request, transport)
    if (!granted) {
      throw new Error('Only video and audio files inside a workspace can be played.')
    }
    return { mediaUrl: granted.mediaUrl, mimeType: granted.mimeType, size: reader.size }
  })
}
