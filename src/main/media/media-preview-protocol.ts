import { randomUUID } from 'node:crypto'
import { extname } from 'node:path'
import { protocol, type WebContents } from 'electron'
import type { Store } from '../persistence'
import type { LocalFileAccess } from '../../shared/local-file-access'
import {
  MEDIA_FILE_MIME_TYPES,
  MEDIA_PREVIEW_SCHEME,
  mediaFileType
} from '../../shared/media-file-extensions'
import { resolveLocalFileRequestPath } from '../ipc/local-file-access-resolution'
import { openLocalRegularFile } from '../ipc/filesystem/local-regular-file-read'
import { abortWhenRendererGone } from '../ipc/renderer-lifetime-abort'
import { createMediaRangeResponse } from './media-range-response'
import {
  openRemoteMediaReader,
  type RemoteMediaAddress,
  type RemoteMediaTransport
} from './remote-media-reader'
import type { RemoteFileVersion } from './remote-file-cache'
import { readRemoteFile } from './remote-file-read'
import { respondWithRemoteFile } from './remote-file-response'
import { sharedRemoteFileCache } from './remote-file-store'

type MediaTarget = { filePath: string; connectionId?: string; access?: LocalFileAccess }
type LocalMediaGrant = { kind: 'local'; target: MediaTarget; store: Store; mimeType: string }
// Why a transport on the grant: main reads a paired host's file per request, never from a path.
type RemoteMediaGrant = {
  kind: 'remote'
  address: RemoteMediaAddress
  transport: RemoteMediaTransport
  mimeType: string
  openResponses: number
}
// Why whole-file: an image decodes only once every byte is here, so main reads it in parallel
// blocks (and from this Mac's cache when unchanged) instead of streaming one range at a time.
type RemoteFileGrant = {
  kind: 'remote-file'
  address: RemoteMediaAddress
  transport: RemoteMediaTransport
  mimeType: string
  knownVersion?: RemoteFileVersion
}
type MediaGrant = LocalMediaGrant | RemoteMediaGrant | RemoteFileGrant
const grants = new Map<string, MediaGrant>()
const senders = new Map<number, Map<string, string>>()

/** A renderer holds this many media URLs; past it the oldest stops resolving. */
const MAX_GRANTS_PER_SENDER = 512
/** One video opens a few range connections at once; past this a grant answers 503. */
const MAX_OPEN_REMOTE_RESPONSES_PER_GRANT = 8

export const MEDIA_PREVIEW_CUSTOM_SCHEME: Electron.CustomScheme = {
  scheme: MEDIA_PREVIEW_SCHEME,
  privileges: { standard: true, secure: true, stream: true }
}

type MediaSender = { sender: Pick<WebContents, 'id' | 'once' | 'removeListener'> }

function ownedGrants(event: MediaSender): Map<string, string> {
  let owned = senders.get(event.sender.id)
  if (!owned) {
    owned = new Map()
    senders.set(event.sender.id, owned)
    const lifetime = abortWhenRendererGone(event.sender)
    const entries = owned
    lifetime.signal.addEventListener(
      'abort',
      () => {
        for (const token of entries.values()) {
          grants.delete(token)
        }
        senders.delete(event.sender.id)
        lifetime.dispose()
      },
      { once: true }
    )
  }
  return owned
}

/** The unguessable URL for `grant`; the same file in the same renderer reuses its token. */
function issueMediaUrl(event: MediaSender, key: string, grant: MediaGrant): string {
  const owned = ownedGrants(event)
  let token = owned.get(key)
  if (!token) {
    if (owned.size >= MAX_GRANTS_PER_SENDER) {
      const oldest = owned.entries().next()
      if (!oldest.done) {
        owned.delete(oldest.value[0])
        grants.delete(oldest.value[1])
      }
    }
    token = randomUUID()
    owned.set(key, token)
    grants.set(token, grant)
  }
  return `${MEDIA_PREVIEW_SCHEME}://file/${token}?revision=${randomUUID()}`
}

export function readMediaPreview(
  event: MediaSender,
  target: MediaTarget,
  store: Store,
  // Why a caller may name the type: research media also streams the raster images it vetted.
  mimeType: string | undefined = MEDIA_FILE_MIME_TYPES[extname(target.filePath).toLowerCase()]
): { content: string; isBinary: boolean; mimeType: string; mediaUrl: string } | null {
  if (!mimeType) {
    return null
  }
  return {
    content: '',
    isBinary: true,
    mimeType,
    mediaUrl: issueMediaUrl(event, JSON.stringify(target), {
      kind: 'local',
      target,
      store,
      mimeType
    })
  }
}

/**
 * A URL that plays one video or audio file of a paired runtime through range reads. The type comes
 * from the path's extension here, never from the caller, so no other file kind can be granted.
 */
export function grantRemoteMediaPreview(
  event: MediaSender,
  address: RemoteMediaAddress,
  transport: RemoteMediaTransport
): { mimeType: string; mediaUrl: string } | null {
  const mimeType = MEDIA_FILE_MIME_TYPES[extname(address.relativePath).toLowerCase()]
  if (!mimeType) {
    return null
  }
  return {
    mimeType,
    mediaUrl: issueMediaUrl(event, JSON.stringify(['remote', address]), {
      kind: 'remote',
      address,
      transport,
      mimeType,
      openResponses: 0
    })
  }
}

/**
 * A URL that shows one raster image of a paired runtime. Like video, the type comes from the
 * path's extension here, so no other file kind can be granted; the image is read whole when the
 * URL is first loaded, not now, so asking for it costs no round trip.
 */
export function grantRemoteImagePreview(
  event: MediaSender,
  address: RemoteMediaAddress,
  transport: RemoteMediaTransport,
  knownVersion?: RemoteFileVersion
): { mimeType: string; mediaUrl: string } | null {
  // Why raster only (mediaFileType's images): an SVG is a document that can carry script.
  const type = mediaFileType(address.relativePath)
  if (type?.kind !== 'image') {
    return null
  }
  const { mimeType } = type
  return {
    mimeType,
    mediaUrl: issueMediaUrl(event, JSON.stringify(['remote-file', address, knownVersion ?? null]), {
      kind: 'remote-file',
      address,
      transport,
      mimeType,
      ...(knownVersion ? { knownVersion } : {})
    })
  }
}

async function handleRemoteMediaRequest(
  request: Request,
  grant: RemoteMediaGrant
): Promise<Response> {
  if (grant.openResponses >= MAX_OPEN_REMOTE_RESPONSES_PER_GRANT) {
    return new Response(null, { status: 503, headers: { 'Retry-After': '1' } })
  }
  grant.openResponses += 1
  let released = false
  const release = (): void => {
    if (!released) {
      released = true
      grant.openResponses -= 1
    }
  }
  try {
    const reader = await openRemoteMediaReader(
      grant.address,
      grant.transport,
      undefined,
      request.signal
    )
    return await createMediaRangeResponse(request, grant.mimeType, {
      size: reader.size,
      read: reader.read,
      close: async () => {
        release()
        await reader.close()
      }
    })
  } catch {
    release()
    return new Response(null, { status: 404 })
  }
}

export async function handleMediaPreviewRequest(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const grant = url.hostname === 'file' ? grants.get(url.pathname.slice(1)) : undefined
  if (!grant) {
    return new Response(null, { status: 404 })
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405 })
  }
  if (grant.kind === 'remote') {
    return handleRemoteMediaRequest(request, grant)
  }
  if (grant.kind === 'remote-file') {
    return respondWithRemoteFile(request, grant)
  }
  try {
    const { target, store, mimeType } = grant
    // Why: this process serves no SSH filesystem.
    if (target.connectionId) {
      return new Response(null, { status: 404 })
    }
    const filePath = await resolveLocalFileRequestPath(target.filePath, target.access, store)
    const { handle, stats } = await openLocalRegularFile(filePath)
    return await createMediaRangeResponse(request, mimeType, {
      size: stats.size,
      read: async (offset, length) => {
        const buffer = Buffer.alloc(length)
        const { bytesRead } = await handle.read(buffer, 0, length, offset)
        return buffer.subarray(0, bytesRead)
      },
      close: () => handle.close()
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}

/** The grant behind one of this renderer's media URLs, or null for any other URL. */
function ownedGrant(event: MediaSender, mediaUrl: string): MediaGrant | null {
  let url: URL
  try {
    url = new URL(mediaUrl)
  } catch {
    return null
  }
  if (url.protocol !== `${MEDIA_PREVIEW_SCHEME}:` || url.hostname !== 'file') {
    return null
  }
  const token = url.pathname.slice(1)
  const owned = senders.get(event.sender.id)
  if (!owned || ![...owned.values()].includes(token)) {
    return null
  }
  return grants.get(token) ?? null
}

/**
 * The bytes behind one of this renderer's image URLs, for Copy image and Save image as; a renderer
 * can only name a URL main issued to it. Video and audio stay streamed and are refused here.
 */
export async function readGrantedImage(
  event: MediaSender,
  mediaUrl: string,
  maxBytes: number
): Promise<{ bytes: Buffer; mimeType: string; relativePath: string } | null> {
  const grant = ownedGrant(event, mediaUrl)
  if (!grant || !grant.mimeType.startsWith('image/')) {
    return null
  }
  if (grant.kind === 'remote-file') {
    const read = await readRemoteFile(grant.address, grant.transport, {
      cache: sharedRemoteFileCache(),
      maxBytes,
      verifyBeforeReturn: true
    })
    return { bytes: read.bytes, mimeType: grant.mimeType, relativePath: grant.address.relativePath }
  }
  if (grant.kind === 'local' && !grant.target.connectionId) {
    const filePath = await resolveLocalFileRequestPath(
      grant.target.filePath,
      grant.target.access,
      grant.store
    )
    const { handle, stats } = await openLocalRegularFile(filePath)
    try {
      if (stats.size > maxBytes) {
        return null
      }
      const bytes = Buffer.alloc(stats.size)
      const { bytesRead } = await handle.read(bytes, 0, stats.size, 0)
      return {
        bytes: bytes.subarray(0, bytesRead),
        mimeType: grant.mimeType,
        relativePath: filePath
      }
    } finally {
      await handle.close()
    }
  }
  return null
}

export function installMediaPreviewProtocolHandler(): void {
  protocol.handle(MEDIA_PREVIEW_SCHEME, handleMediaPreviewRequest)
}
