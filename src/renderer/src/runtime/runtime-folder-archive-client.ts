// A folder saved to this computer as one zip: the host builds it and hands it over a chunk at a
// time (files.archive); a server that does not know the method is read file by file instead.
import {
  emptyArchiveSkipped,
  folderArchiveFileName,
  type FolderArchiveChunk,
  type FolderArchiveSkipped
} from '../../../shared/folder-archive'
import { decodeBase64Bytes, encodeBase64Bytes } from '@/lib/fast-base64'
import type { RuntimeFileOperationArgs } from './runtime-file-client-types'
import { getRelativePathInsideWorktree } from './runtime-file-routing'
import { callRuntimeRpc } from './runtime-rpc-client'
import { RuntimeRpcCallError } from './runtime-rpc-result'
import { toRuntimeWorktreeSelector } from './runtime-worktree-selector'
import { abortError, buildClientSideArchive } from './runtime-folder-archive-fallback'

export type FolderZipProgress = {
  /** 0 to 1 once the total is known; null while the host is still counting. */
  fraction: number | null
  filesDone: number
  filesTotal: number | null
}

export type FolderZipOutcome =
  | { canceled: true }
  | {
      canceled: false
      destinationPath: string
      folderName: string
      skipped: FolderArchiveSkipped
      includeHeavy: boolean
      viaFallback: boolean
    }

export type FolderZipRequest = {
  context: RuntimeFileOperationArgs
  /** The folder's absolute path in the project (the project root for the whole project). */
  folderPath: string
  /** What the folder is called, for the saved file's name. */
  folderName: string
  includeHeavy?: boolean
  signal?: AbortSignal
  onProgress?: (progress: FolderZipProgress) => void
}

export type ArchiveAddress = {
  target: RuntimeFileOperationArgs['target']
  worktree: string
  relativePath: string
}

export function archiveAddress(
  context: RuntimeFileOperationArgs,
  folderPath: string
): ArchiveAddress {
  const relativePath = getRelativePathInsideWorktree(context.worktreePath, folderPath)
  if (!context.worktreeId || relativePath === null) {
    throw new Error('This folder is outside the project.')
  }
  return {
    target: context.target,
    worktree: toRuntimeWorktreeSelector(context.worktreeId),
    relativePath
  }
}

/** The result of `work`, or an abort error the moment the signal fires; the host call itself runs on. */
function raceAbort<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) {
    return work
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(abortError())
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

function isUnsupportedHost(error: unknown): boolean {
  return error instanceof RuntimeRpcCallError && error.code === 'method_not_found'
}

/** Saves a zip of the folder where the person picks; resolves canceled when they close the dialog or press Cancel. */
export async function downloadFolderZip(request: FolderZipRequest): Promise<FolderZipOutcome> {
  const includeHeavy = request.includeHeavy === true
  const address = archiveAddress(request.context, request.folderPath)
  const download = await window.api.fs.startDownloadedFile({
    suggestedName: folderArchiveFileName(request.folderName, includeHeavy)
  })
  if (download.canceled) {
    return { canceled: true }
  }
  let finished = false
  request.onProgress?.({ fraction: null, filesDone: 0, filesTotal: null })
  try {
    const sink = async (bytes: Uint8Array): Promise<void> => {
      if (bytes.byteLength > 0) {
        await window.api.fs.appendDownloadedFileChunk({
          transferId: download.transferId,
          contentBase64: encodeBase64Bytes(bytes)
        })
      }
    }
    let summary: { skipped: FolderArchiveSkipped; viaFallback: boolean }
    try {
      summary = {
        skipped: await pullHostArchive(address, includeHeavy, sink, request),
        viaFallback: false
      }
    } catch (error) {
      if (!isUnsupportedHost(error) || address.target.kind !== 'environment') {
        throw error
      }
      summary = {
        skipped: await buildClientSideArchive(request, includeHeavy, sink),
        viaFallback: true
      }
    }
    const result = await window.api.fs.finishDownloadedFile({ transferId: download.transferId })
    finished = true
    return {
      canceled: false,
      destinationPath: result.destinationPath,
      folderName: request.folderName,
      includeHeavy,
      ...summary
    }
  } catch (error) {
    if (request.signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      return { canceled: true }
    }
    throw error
  } finally {
    if (!finished) {
      await window.api.fs.cancelDownloadedFile({ transferId: download.transferId }).catch(() => {})
    }
  }
}

async function pullHostArchive(
  address: ArchiveAddress,
  includeHeavy: boolean,
  sink: (bytes: Uint8Array) => Promise<void>,
  request: FolderZipRequest
): Promise<FolderArchiveSkipped> {
  let archiveId: string | undefined
  let offset = 0
  let skipped = emptyArchiveSkipped()
  const call = (extra: Record<string, unknown>): Promise<FolderArchiveChunk> =>
    callRuntimeRpc<FolderArchiveChunk>(
      address.target,
      'files.archive',
      {
        worktree: address.worktree,
        relativePath: address.relativePath,
        includeHeavy,
        ...extra
      },
      { timeoutMs: 120_000 }
    )
  try {
    for (;;) {
      if (request.signal?.aborted) {
        throw abortError()
      }
      const chunk = await raceAbort(call(archiveId ? { archiveId, offset } : {}), request.signal)
      archiveId = chunk.archiveId
      if (chunk.skipped) {
        skipped = chunk.skipped
      }
      await sink(decodeBase64Bytes(chunk.contentBase64))
      offset += chunk.bytesRead
      request.onProgress?.({
        fraction:
          chunk.sourceBytesTotal > 0
            ? Math.min(1, chunk.sourceBytesDone / chunk.sourceBytesTotal)
            : chunk.eof
              ? 1
              : null,
        filesDone: chunk.filesDone,
        filesTotal: chunk.filesTotal
      })
      if (chunk.eof) {
        return skipped
      }
      if (chunk.bytesRead <= 0) {
        throw new Error('The server stopped sending the zip.')
      }
    }
  } catch (error) {
    if (archiveId) {
      // A host that is still holding the archive is told to let go; an expired one does not mind.
      void call({ archiveId, cancel: true }).catch(() => {})
    }
    throw error
  }
}
