import { createMediaRangeResponse } from './media-range-response'
import type { RemoteFileVersion } from './remote-file-cache'
import { readRemoteFile } from './remote-file-read'
import { REMOTE_IMAGE_MAX_BYTES, sharedRemoteFileCache } from './remote-file-store'
import type { RemoteMediaAddress, RemoteMediaTransport } from './remote-media-reader'

function bufferMediaReader(bytes: Buffer) {
  return {
    size: bytes.length,
    read: async (offset: number, length: number) => bytes.subarray(offset, offset + length),
    close: async () => {}
  }
}

/** One granted remote image, read whole (from this Mac's cache when unchanged) and served. */
export async function respondWithRemoteFile(
  request: Request,
  grant: {
    address: RemoteMediaAddress
    transport: RemoteMediaTransport
    mimeType: string
    knownVersion?: RemoteFileVersion
  }
): Promise<Response> {
  try {
    const read = await readRemoteFile(grant.address, grant.transport, {
      cache: sharedRemoteFileCache(),
      maxBytes: REMOTE_IMAGE_MAX_BYTES,
      signal: request.signal,
      ...(grant.knownVersion ? { knownVersion: grant.knownVersion } : {})
    })
    return await createMediaRangeResponse(request, grant.mimeType, bufferMediaReader(read.bytes))
  } catch {
    return new Response(null, { status: 404 })
  }
}
