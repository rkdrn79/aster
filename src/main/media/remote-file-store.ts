import path from 'node:path'
import { app } from 'electron'
import { createRemoteFileCache, type RemoteFileCache } from './remote-file-cache'

/** Room for a few hundred figures, plots and run images; the oldest go first. */
const REMOTE_FILE_CACHE_BYTES = 256 * 1024 * 1024
/** A single copy past this is read but never kept (a long video or a dataset dump). */
export const REMOTE_FILE_CACHE_ENTRY_BYTES = 48 * 1024 * 1024

/** The largest picture main reads for a page to show (the paged preview's cap was 50 MB). */
export const REMOTE_IMAGE_MAX_BYTES = 64 * 1024 * 1024

let cache: RemoteFileCache | null = null

/** The app's copy of files read from paired servers, under its user-data cache folder. */
export function sharedRemoteFileCache(): RemoteFileCache | null {
  if (!cache) {
    try {
      cache = createRemoteFileCache({
        directory: path.join(app.getPath('userData'), 'Cache', 'remote-files'),
        maxBytes: REMOTE_FILE_CACHE_BYTES,
        maxEntryBytes: REMOTE_FILE_CACHE_ENTRY_BYTES
      })
    } catch {
      return null
    }
  }
  return cache
}
