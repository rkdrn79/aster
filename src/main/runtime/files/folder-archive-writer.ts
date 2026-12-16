import { constants } from 'node:fs'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import { isDescendantOrEqual } from '../../ipc/filesystem-path-containment'
import {
  FOLDER_ARCHIVE_MAX_BYTES,
  FOLDER_ARCHIVE_MAX_ENTRIES,
  archiveStoresRaw,
  emptyArchiveSkipped,
  folderArchiveRefusalMessage,
  isHeavyArchiveFolderName,
  isVirtualenvArchiveFolder,
  noteSkippedFolder,
  type FolderArchiveSkipped
} from '../../../shared/folder-archive'

const READ_BLOCK_BYTES = 256 * 1024
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0
const READ_FLAGS = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | NO_FOLLOW
const UNIX_FILE = 0o100000
const UNIX_DIRECTORY = 0o040000
const UNIX_SYMLINK = 0o120000
const DOS_DIRECTORY_FLAG = 0x10

type ArchiveTime = { mtime: Date; mode: number }

export type FolderArchiveEntry =
  | ({ kind: 'file'; absolutePath: string; relativePath: string; size: number } & ArchiveTime)
  | ({ kind: 'directory'; relativePath: string } & ArchiveTime)
  | ({ kind: 'link'; relativePath: string; target: string } & ArchiveTime)

export type FolderArchivePlan = {
  entries: FolderArchiveEntry[]
  fileCount: number
  totalBytes: number
  skipped: FolderArchiveSkipped
}

export type FolderArchivePlanOptions = {
  includeHeavy: boolean
  maxBytes?: number
  maxEntries?: number
  signal?: AbortSignal
}

function toUnixAttributes(type: number, mode: number): number {
  return (((type | (mode & 0o777)) << 16) | 0) >>> 0
}

/**
 * What a zip of this folder holds, found without reading any file. Everything stays under the
 * folder's real path: a link is kept only when it resolves inside, anything else is left out and
 * counted. Stops early, with a refusal, once it is clear the limits will be passed.
 */
export async function planFolderArchive(
  rootReal: string,
  options: FolderArchivePlanOptions
): Promise<FolderArchivePlan> {
  const maxBytes = options.maxBytes ?? FOLDER_ARCHIVE_MAX_BYTES
  const maxEntries = options.maxEntries ?? FOLDER_ARCHIVE_MAX_ENTRIES
  const plan: FolderArchivePlan = {
    entries: [],
    fileCount: 0,
    totalBytes: 0,
    skipped: emptyArchiveSkipped()
  }
  const refuseIfOver = (): void => {
    if (plan.totalBytes > maxBytes) {
      throw new Error(
        folderArchiveRefusalMessage({
          kind: 'too-large',
          totalBytes: plan.totalBytes,
          maxBytes,
          atLeast: true
        })
      )
    }
    if (plan.entries.length > maxEntries) {
      throw new Error(
        folderArchiveRefusalMessage({
          kind: 'too-many-files',
          count: plan.entries.length,
          maxEntries
        })
      )
    }
  }

  // Returns how many entries the folder added, so an empty one can be listed itself.
  const walk = async (absolute: string, relativeBase: string, isRoot: boolean): Promise<number> => {
    options.signal?.throwIfAborted()
    const children = await readdir(absolute, { withFileTypes: true }).catch(() => null)
    if (!children) {
      plan.skipped.unreadable += 1
      return 0
    }
    if (
      !isRoot &&
      !options.includeHeavy &&
      isVirtualenvArchiveFolder(children.map((child) => child.name))
    ) {
      noteSkippedFolder(plan.skipped, relativeBase)
      return -1
    }
    children.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    let added = 0
    for (const child of children) {
      const childRelative = relativeBase ? `${relativeBase}/${child.name}` : child.name
      const childAbsolute = join(absolute, child.name)
      if (child.isDirectory()) {
        if (!options.includeHeavy && isHeavyArchiveFolderName(child.name)) {
          noteSkippedFolder(plan.skipped, childRelative)
          continue
        }
        const stats = await lstat(childAbsolute).catch(() => null)
        const count = await walk(childAbsolute, childRelative, false)
        if (count < 0) {
          continue
        }
        if (count === 0 && stats) {
          plan.entries.push({
            kind: 'directory',
            relativePath: childRelative,
            mtime: stats.mtime,
            mode: stats.mode
          })
          added += 1
        } else {
          added += count
        }
      } else if (child.isFile()) {
        const stats = await lstat(childAbsolute).catch(() => null)
        if (!stats?.isFile()) {
          plan.skipped.unreadable += 1
          continue
        }
        plan.entries.push({
          kind: 'file',
          absolutePath: childAbsolute,
          relativePath: childRelative,
          size: stats.size,
          mtime: stats.mtime,
          mode: stats.mode
        })
        plan.fileCount += 1
        plan.totalBytes += stats.size
        added += 1
      } else if (child.isSymbolicLink()) {
        const link = await planLink(rootReal, childAbsolute, childRelative)
        if (link) {
          plan.entries.push(link)
          added += 1
        } else {
          plan.skipped.links += 1
        }
      } else {
        plan.skipped.special += 1
      }
      refuseIfOver()
    }
    return added
  }

  await walk(rootReal, '', true)
  return plan
}

async function planLink(
  rootReal: string,
  absolute: string,
  relativePath: string
): Promise<FolderArchiveEntry | null> {
  try {
    const resolved = await realpath(absolute)
    if (!isDescendantOrEqual(resolved, rootReal)) {
      return null
    }
    const stats = await lstat(absolute)
    // A link is written relative, so the unzipped copy points inside itself, never at this host.
    const target = relative(dirname(absolute), resolved).split(sep).join('/') || '.'
    return { kind: 'link', relativePath, target, mtime: stats.mtime, mode: stats.mode }
  } catch {
    return null
  }
}

export type FolderArchiveProgress = {
  filesDone: number
  sourceBytesDone: number
}

/**
 * The zip's bytes, produced as they are asked for: reading stops while the consumer is not
 * pulling. A file that leaves the folder between the plan and its read is skipped, not followed.
 */
export async function* streamFolderArchive(
  plan: FolderArchivePlan,
  rootReal: string,
  folderName: string,
  progress: FolderArchiveProgress,
  options: { includeHeavy: boolean; maxBytes?: number; signal?: AbortSignal }
): AsyncGenerator<Uint8Array, void, void> {
  const maxBytes = options.maxBytes ?? FOLDER_ARCHIVE_MAX_BYTES
  const out: Uint8Array[] = []
  let failure: Error | null = null
  const zip = new Zip((error, chunk) => {
    if (error) {
      failure = error
    } else {
      out.push(chunk)
    }
  })
  const takeOutput = (): Uint8Array[] => {
    if (failure) {
      throw failure
    }
    return out.splice(0)
  }
  const add = (entry: ZipPassThrough | ZipDeflate, time: ArchiveTime, attrs: number): void => {
    entry.mtime = time.mtime
    entry.os = 3
    entry.attrs = attrs
    zip.add(entry)
  }

  try {
    for (const entry of plan.entries) {
      options.signal?.throwIfAborted()
      const name = `${folderName}/${entry.relativePath}`
      if (entry.kind === 'directory') {
        const item = new ZipPassThrough(`${name}/`)
        add(item, entry, toUnixAttributes(UNIX_DIRECTORY, entry.mode) | DOS_DIRECTORY_FLAG)
        item.push(new Uint8Array(0), true)
      } else if (entry.kind === 'link') {
        const item = new ZipPassThrough(name)
        add(item, entry, toUnixAttributes(UNIX_SYMLINK, 0o777))
        item.push(new TextEncoder().encode(entry.target), true)
      } else {
        const handle = await openInsideRoot(entry.absolutePath, rootReal)
        if (!handle) {
          plan.skipped.unreadable += 1
          progress.sourceBytesDone += entry.size
          continue
        }
        const item = archiveStoresRaw(entry.relativePath)
          ? new ZipPassThrough(name)
          : new ZipDeflate(name, { level: 6 })
        add(item, entry, toUnixAttributes(UNIX_FILE, entry.mode))
        try {
          for (;;) {
            options.signal?.throwIfAborted()
            const block = Buffer.allocUnsafe(READ_BLOCK_BYTES)
            const { bytesRead } = await handle.read(block, 0, READ_BLOCK_BYTES, null)
            if (bytesRead === 0) {
              break
            }
            progress.sourceBytesDone += bytesRead
            if (progress.sourceBytesDone > maxBytes + READ_BLOCK_BYTES) {
              throw new Error(
                folderArchiveRefusalMessage({
                  kind: 'too-large',
                  totalBytes: progress.sourceBytesDone,
                  maxBytes,
                  atLeast: true
                })
              )
            }
            item.push(block.subarray(0, bytesRead), false)
            yield* takeOutput()
          }
        } finally {
          await handle.close()
        }
        item.push(new Uint8Array(0), true)
      }
      progress.filesDone += 1
      yield* takeOutput()
    }
    zip.end()
    yield* takeOutput()
  } finally {
    zip.terminate()
  }
}

async function openInsideRoot(
  absolutePath: string,
  rootReal: string
): Promise<Awaited<ReturnType<typeof open>> | null> {
  let handle: Awaited<ReturnType<typeof open>>
  try {
    handle = await open(absolutePath, READ_FLAGS)
  } catch {
    return null
  }
  try {
    const stats = await handle.stat()
    if (!stats.isFile() || !isDescendantOrEqual(await realpath(absolutePath), rootReal)) {
      await handle.close()
      return null
    }
    return handle
  } catch {
    await handle.close().catch(() => undefined)
    return null
  }
}
