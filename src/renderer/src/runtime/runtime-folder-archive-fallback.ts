import { Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import type { DirEntry } from '../../../shared/filesystem-entry-types'
import type { RuntimeFileReadChunkResult } from '../../../shared/runtime-types'
import {
  FOLDER_ARCHIVE_CHUNK_BYTES,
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
import { decodeBase64Bytes } from '@/lib/fast-base64'
import { readRuntimeDirectory } from './runtime-file-mutation-client'
import { callRuntimeRpc } from './runtime-rpc-client'
import { archiveAddress, type FolderZipRequest } from './runtime-folder-archive-client'

export function abortError(): Error {
  return new DOMException('The download was cancelled.', 'AbortError')
}

type PlannedFile = { path: string; relativePath: string }

/** The older-server route: the same leave-outs, the same limits, read through files.readDir and files.readChunk. */
export async function buildClientSideArchive(
  request: FolderZipRequest,
  includeHeavy: boolean,
  sink: (bytes: Uint8Array) => Promise<void>
): Promise<FolderArchiveSkipped> {
  const skipped = emptyArchiveSkipped()
  const files: PlannedFile[] = []
  const emptyFolders: string[] = []
  const walk = async (
    folderPath: string,
    relativeBase: string,
    isRoot: boolean
  ): Promise<number> => {
    if (request.signal?.aborted) {
      throw abortError()
    }
    const children: DirEntry[] = await readRuntimeDirectory(request.context, folderPath).catch(
      () => []
    )
    if (
      !isRoot &&
      !includeHeavy &&
      isVirtualenvArchiveFolder(children.map((child) => child.name))
    ) {
      noteSkippedFolder(skipped, relativeBase)
      return -1
    }
    let added = 0
    for (const child of [...children].sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const childPath = `${folderPath.replace(/[\\/]+$/, '')}/${child.name}`
      const childRelative = relativeBase ? `${relativeBase}/${child.name}` : child.name
      if (child.isSymlink) {
        // A link cannot be proven to stay inside the folder from here, so it is never followed.
        skipped.links += 1
      } else if (child.isDirectory) {
        if (!includeHeavy && isHeavyArchiveFolderName(child.name)) {
          noteSkippedFolder(skipped, childRelative)
          continue
        }
        const count = await walk(childPath, childRelative, false)
        if (count === 0) {
          emptyFolders.push(childRelative)
        }
        added += Math.max(count, 0)
      } else {
        files.push({ path: childPath, relativePath: childRelative })
        added += 1
      }
      if (files.length + emptyFolders.length > FOLDER_ARCHIVE_MAX_ENTRIES) {
        throw new Error(
          folderArchiveRefusalMessage({
            kind: 'too-many-files',
            count: files.length,
            maxEntries: FOLDER_ARCHIVE_MAX_ENTRIES
          })
        )
      }
    }
    return added
  }
  await walk(request.folderPath, '', true)

  const root = request.folderName
  const pending: Uint8Array[] = []
  let failure: Error | null = null
  const zip = new Zip((error, piece) => {
    if (error) {
      failure = error
    } else {
      pending.push(piece)
    }
  })
  const flush = async (): Promise<void> => {
    if (failure) {
      throw failure
    }
    for (const piece of pending.splice(0)) {
      await sink(piece)
    }
  }
  let bytesRead = 0
  const total = files.length
  try {
    for (const folder of emptyFolders) {
      const entry = new ZipPassThrough(`${root}/${folder}/`)
      zip.add(entry)
      entry.push(new Uint8Array(0), true)
    }
    for (const [index, file] of files.entries()) {
      const entry = archiveStoresRaw(file.relativePath)
        ? new ZipPassThrough(`${root}/${file.relativePath}`)
        : new ZipDeflate(`${root}/${file.relativePath}`, { level: 6 })
      zip.add(entry)
      const fileAddress = archiveAddress(request.context, file.path)
      let offset = 0
      for (;;) {
        if (request.signal?.aborted) {
          throw abortError()
        }
        const chunk = await callRuntimeRpc<RuntimeFileReadChunkResult>(
          fileAddress.target,
          'files.readChunk',
          {
            worktree: fileAddress.worktree,
            relativePath: fileAddress.relativePath,
            offset,
            length: FOLDER_ARCHIVE_CHUNK_BYTES
          },
          { timeoutMs: 60_000 }
        ).catch(() => null)
        if (!chunk) {
          skipped.unreadable += 1
          break
        }
        bytesRead += chunk.bytesRead
        if (bytesRead > FOLDER_ARCHIVE_MAX_BYTES) {
          throw new Error(
            folderArchiveRefusalMessage({
              kind: 'too-large',
              totalBytes: bytesRead,
              maxBytes: FOLDER_ARCHIVE_MAX_BYTES,
              atLeast: true
            })
          )
        }
        offset += chunk.bytesRead
        if (chunk.bytesRead > 0) {
          entry.push(decodeBase64Bytes(chunk.contentBase64), false)
          await flush()
        }
        if (chunk.eof || chunk.bytesRead <= 0) {
          break
        }
      }
      entry.push(new Uint8Array(0), true)
      await flush()
      request.onProgress?.({
        fraction: (index + 1) / Math.max(total, 1),
        filesDone: index + 1,
        filesTotal: total
      })
    }
    zip.end()
    await flush()
  } finally {
    zip.terminate()
  }
  return skipped
}
