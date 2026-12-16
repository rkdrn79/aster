import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  readRasterImageDimensions,
  type RasterImageDimensions
} from '../../shared/raster-image-dimensions'

/** What a cached copy must still match: the file's size and change times when it was read. */
export type RemoteFileVersion = { size: number; mtime: number; ctime?: number }

type CacheEntry = RemoteFileVersion & {
  file: string
  usedAt: number
  width?: number
  height?: number
}

type CacheIndex = { version: 1; entries: Record<string, CacheEntry> }

export type CachedRemoteFile = { bytes: Buffer; dimensions: RasterImageDimensions | null }

export type RemoteFileCache = {
  /** The bytes when `version` still matches; a version without ctime (a listing's) matches any. */
  get: (key: string, version: RemoteFileVersion) => Promise<CachedRemoteFile | null>
  /** The version last cached for `key`, without reading it; null when none. */
  peek: (key: string) => Promise<(RemoteFileVersion & Partial<RasterImageDimensions>) | null>
  put: (key: string, version: RemoteFileVersion, bytes: Buffer) => Promise<void>
}

const INDEX_FILE = 'index.json'
const INDEX_WRITE_DELAY_MS = 1_000

export function sameRemoteFileVersion(
  cached: RemoteFileVersion,
  wanted: RemoteFileVersion
): boolean {
  return (
    cached.size === wanted.size &&
    cached.mtime === wanted.mtime &&
    (wanted.ctime === undefined || cached.ctime === undefined || cached.ctime === wanted.ctime)
  )
}

function isEntry(value: unknown): value is CacheEntry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'file' in value &&
    typeof value.file === 'string' &&
    /^[a-f0-9]{40}-\d+\.bin$/.test(value.file) &&
    'size' in value &&
    Number.isSafeInteger(value.size) &&
    'mtime' in value &&
    typeof value.mtime === 'number' &&
    'usedAt' in value &&
    typeof value.usedAt === 'number'
  )
}

function parseIndex(text: string): CacheIndex {
  const value: unknown = JSON.parse(text)
  const entries: Record<string, CacheEntry> = {}
  const raw =
    typeof value === 'object' && value !== null && 'entries' in value ? value.entries : null
  if (typeof raw === 'object' && raw !== null) {
    for (const [key, entry] of Object.entries(raw)) {
      if (isEntry(entry)) {
        entries[key] = entry
      }
    }
  }
  return { version: 1, entries }
}

/**
 * Whole files read from paired servers, kept on this Mac under the app's cache folder so an image
 * opens again without crossing the link. A copy is served only while the server's size and change
 * times still match; past `maxBytes` the least recently used copies go. Every failure here only
 * costs a download: the cache never throws.
 */
export function createRemoteFileCache({
  directory,
  maxBytes,
  maxEntryBytes,
  now = Date.now
}: {
  directory: string
  maxBytes: number
  maxEntryBytes: number
  now?: () => number
}): RemoteFileCache {
  let loaded: Promise<CacheIndex> | null = null
  let writeTimer: NodeJS.Timeout | null = null
  let writing: Promise<void> = Promise.resolve()

  const load = (): Promise<CacheIndex> => {
    loaded ??= readFile(path.join(directory, INDEX_FILE), 'utf8')
      .then(parseIndex)
      .catch(() => ({ version: 1 as const, entries: {} }))
    return loaded
  }
  const persist = (index: CacheIndex): void => {
    if (writeTimer) {
      return
    }
    writeTimer = setTimeout(() => {
      writeTimer = null
      const text = JSON.stringify(index)
      writing = writing
        .then(async () => {
          const temporary = path.join(directory, `.${INDEX_FILE}.${randomUUID()}`)
          await writeFile(temporary, text)
          await rename(temporary, path.join(directory, INDEX_FILE))
        })
        .catch(() => {})
    }, INDEX_WRITE_DELAY_MS)
    writeTimer.unref?.()
  }
  const drop = async (index: CacheIndex, key: string): Promise<void> => {
    const entry = index.entries[key]
    if (!entry) {
      return
    }
    delete index.entries[key]
    await rm(path.join(directory, entry.file), { force: true }).catch(() => {})
  }
  const prune = async (index: CacheIndex): Promise<void> => {
    const entries = Object.entries(index.entries).toSorted(
      ([, left], [, right]) => left.usedAt - right.usedAt
    )
    let total = entries.reduce((sum, [, entry]) => sum + entry.size, 0)
    for (const [key, entry] of entries) {
      if (total <= maxBytes) {
        break
      }
      total -= entry.size
      await drop(index, key)
    }
  }

  return {
    get: async (key, version) => {
      try {
        const index = await load()
        const entry = index.entries[key]
        if (!entry || !sameRemoteFileVersion(entry, version)) {
          return null
        }
        const bytes = await readFile(path.join(directory, entry.file))
        if (bytes.length !== entry.size) {
          await drop(index, key)
          persist(index)
          return null
        }
        entry.usedAt = now()
        persist(index)
        return {
          bytes,
          dimensions:
            entry.width !== undefined && entry.height !== undefined
              ? { width: entry.width, height: entry.height }
              : null
        }
      } catch {
        return null
      }
    },
    peek: async (key) => {
      const entry = (await load()).entries[key]
      return entry
        ? {
            size: entry.size,
            mtime: entry.mtime,
            ...(entry.ctime === undefined ? {} : { ctime: entry.ctime }),
            ...(entry.width === undefined ? {} : { width: entry.width, height: entry.height })
          }
        : null
    },
    put: async (key, version, bytes) => {
      if (bytes.length !== version.size || bytes.length > maxEntryBytes) {
        return
      }
      try {
        const index = await load()
        await mkdir(directory, { recursive: true })
        // Why a name per version: a reader of the previous copy never sees a half-written one.
        const file = `${createHash('sha1').update(key).digest('hex')}-${version.mtime >>> 0}.bin`
        const temporary = path.join(directory, `.${file}.${randomUUID()}`)
        await writeFile(temporary, bytes)
        const previous = index.entries[key]
        await rename(temporary, path.join(directory, file))
        if (previous && previous.file !== file) {
          await rm(path.join(directory, previous.file), { force: true }).catch(() => {})
        }
        const dimensions = readRasterImageDimensions(bytes)
        index.entries[key] = {
          size: version.size,
          mtime: version.mtime,
          ...(version.ctime === undefined ? {} : { ctime: version.ctime }),
          file,
          usedAt: now(),
          ...dimensions
        }
        await prune(index)
        persist(index)
      } catch {
        // A full or unwritable disk only costs the next open a download.
      }
    }
  }
}
