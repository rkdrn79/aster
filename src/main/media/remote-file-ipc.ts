import { copyFile, writeFile } from 'node:fs/promises'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { mediaFileType } from '../../shared/media-file-extensions'
import { resolveLocalFileRequestPath } from '../ipc/local-file-access-resolution'
import {
  cleanupLocalTransferPath,
  createSiblingTransferPath,
  inspectDownloadDestination,
  promoteDownloadedFile
} from '../ipc/filesystem/filesystem-download-promotion'
import { mainProcessState } from '../startup/main-process-state'
import { chooseDownloadDestination } from './download-folder'
import { registerDragOutIpcHandlers } from './drag-out-ipc'
import { grantRemoteImagePreview, readGrantedImage } from './media-preview-protocol'
import { readRemoteFile, remoteFileCacheKey } from './remote-file-read'
import { sharedRemoteFileCache } from './remote-file-store'
import { isWorktreeRelativeMediaPath, runtimeEnvironmentMediaTransport } from './remote-media-ipc'
import type { RemoteMediaAddress, RemoteMediaTransport } from './remote-media-reader'

/** Bytes a renderer may take in one reply (a scene with photos, a figure's PDF). */
export const REMOTE_FILE_READ_MAX_BYTES = 64 * 1024 * 1024
/** A download is written from memory; past this, the Files panel's streamed download fits better. */
export const REMOTE_FILE_DOWNLOAD_MAX_BYTES = 256 * 1024 * 1024
/** Copy image and Save image as take a picture, not a dataset. */
const GRANTED_IMAGE_MAX_BYTES = 64 * 1024 * 1024

export const addressSchema = z
  .object({
    environmentId: z.string().min(1).max(256),
    worktree: z.string().min(1).max(512),
    relativePath: z.string().min(1).max(4096),
    expectedEnvironmentPairingRevision: z.number().int().nonnegative().optional()
  })
  .strict()

const versionSchema = z
  .object({ size: z.number().int().nonnegative(), mtime: z.number().nonnegative() })
  .strict()

const imageUrlSchema = addressSchema.extend({ version: versionSchema.optional() }).strict()

const readSchema = addressSchema
  .extend({ maxBytes: z.number().int().positive().max(REMOTE_FILE_READ_MAX_BYTES) })
  .strict()

const suggestedNameSchema = z.string().min(1).max(255)

const saveCopySchema = z
  .object({
    source: z.discriminatedUnion('kind', [
      addressSchema.extend({ kind: z.literal('remote') }).strict(),
      z
        .object({
          kind: z.literal('local'),
          filePath: z.string().min(1).max(4096),
          access: z.unknown().optional()
        })
        .strict()
    ]),
    suggestedName: suggestedNameSchema
  })
  .strict()

const saveBytesSchema = z
  .object({
    bytes: z
      .instanceof(Uint8Array)
      .refine((bytes) => bytes.byteLength <= REMOTE_FILE_DOWNLOAD_MAX_BYTES),
    suggestedName: suggestedNameSchema
  })
  .strict()

const grantedImageSchema = z
  .object({ mediaUrl: z.string().min(1).max(512), suggestedName: suggestedNameSchema.optional() })
  .strict()

export function remoteAddress(raw: z.infer<typeof addressSchema>): RemoteMediaAddress | null {
  if (!isWorktreeRelativeMediaPath(raw.relativePath)) {
    return null
  }
  return {
    environmentId: raw.environmentId,
    worktree: raw.worktree,
    relativePath: raw.relativePath,
    ...(raw.expectedEnvironmentPairingRevision === undefined
      ? {}
      : { expectedEnvironmentPairingRevision: raw.expectedEnvironmentPairingRevision })
  }
}

/** The image grant a renderer asks for, or null when it names no raster image in a worktree. */
export function parseRemoteImageRequest(
  raw: unknown
): { address: RemoteMediaAddress; version?: { size: number; mtime: number } } | null {
  const parsed = imageUrlSchema.safeParse(raw)
  if (!parsed.success) {
    return null
  }
  const { version, ...rest } = parsed.data
  const address = remoteAddress(rest)
  if (!address || mediaFileType(address.relativePath)?.kind !== 'image') {
    return null
  }
  return { address, ...(version ? { version } : {}) }
}

/** Writes `bytes` (or the local file `copyFrom`) to `destination` through a sibling temp file. */
async function writeDownload(
  destination: string,
  content: { bytes: Buffer } | { copyFrom: string }
): Promise<void> {
  const { existed } = await inspectDownloadDestination(destination)
  const temporary = createSiblingTransferPath(destination, 'download')
  let promoted = false
  try {
    await ('bytes' in content
      ? writeFile(temporary, content.bytes)
      : copyFile(content.copyFrom, temporary))
    await promoteDownloadedFile(temporary, destination, existed)
    promoted = true
  } finally {
    if (!promoted) {
      await cleanupLocalTransferPath(temporary)
    }
  }
}

export type SaveCopyResult = { canceled: true } | { canceled: false; destinationPath: string }

/** Saves one file of a project to a folder the person picks, from whichever host holds it. */
export async function saveFileCopy(
  event: Pick<IpcMainInvokeEvent, 'sender'>,
  raw: unknown,
  transport: RemoteMediaTransport
): Promise<SaveCopyResult> {
  const parsed = saveCopySchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error('This download request is not valid.')
  }
  const { source, suggestedName } = parsed.data
  if (source.kind === 'remote') {
    const { kind: _kind, ...rest } = source
    const address = remoteAddress(rest)
    if (!address) {
      throw new Error('Only files inside the workspace can be downloaded.')
    }
    // Why read before the dialog: a missing file or a dropped server fails at once, not after a
    // folder was chosen; the copy is usually already here from showing it.
    const read = await readRemoteFile(address, transport, {
      cache: sharedRemoteFileCache(),
      maxBytes: REMOTE_FILE_DOWNLOAD_MAX_BYTES,
      verifyBeforeReturn: true
    })
    const destination = await chooseDownloadDestination(event.sender, suggestedName)
    if (!destination) {
      return { canceled: true }
    }
    await writeDownload(destination, { bytes: read.bytes })
    return { canceled: false, destinationPath: destination }
  }
  const store = mainProcessState.store
  if (!store) {
    throw new Error('Project storage is not ready. Try again after startup.')
  }
  const filePath = await resolveLocalFileRequestPath(source.filePath, source.access, store)
  const destination = await chooseDownloadDestination(event.sender, suggestedName)
  if (!destination) {
    return { canceled: true }
  }
  await writeDownload(destination, { copyFrom: filePath })
  return { canceled: false, destinationPath: destination }
}

/**
 * Whole-file reads and downloads from paired servers through main: parallel blocks, this Mac's
 * cache of unchanged files, and image URLs the browser decodes itself. The host still checks every
 * path against the worktree; main refuses absolute or `..` paths before asking.
 */
export function registerRemoteFileIpcHandlers(
  transport: RemoteMediaTransport = runtimeEnvironmentMediaTransport()
): void {
  ipcMain.handle('media:remoteImageUrl', async (event, raw: unknown) => {
    const request = parseRemoteImageRequest(raw)
    if (!request) {
      throw new Error('Only PNG, JPEG, GIF and WebP images inside a workspace can be shown.')
    }
    const granted = grantRemoteImagePreview(event, request.address, transport, request.version)
    if (!granted) {
      throw new Error('Only PNG, JPEG, GIF and WebP images inside a workspace can be shown.')
    }
    // Why the last copy's size: the view reserves the picture's box before a byte arrives.
    const known = await sharedRemoteFileCache()
      ?.peek(remoteFileCacheKey(request.address))
      .catch(() => null)
    return {
      mediaUrl: granted.mediaUrl,
      mimeType: granted.mimeType,
      dimensions:
        known?.width !== undefined && known.height !== undefined
          ? { width: known.width, height: known.height }
          : null
    }
  })

  ipcMain.handle('media:remoteFileRead', async (_event, raw: unknown) => {
    const parsed = readSchema.safeParse(raw)
    if (!parsed.success) {
      throw new Error('Only files inside a workspace can be read.')
    }
    const { maxBytes, ...rest } = parsed.data
    const address = remoteAddress(rest)
    if (!address) {
      throw new Error('Only files inside a workspace can be read.')
    }
    const read = await readRemoteFile(address, transport, {
      cache: sharedRemoteFileCache(),
      maxBytes,
      verifyBeforeReturn: true
    })
    return {
      bytes: new Uint8Array(read.bytes.buffer, read.bytes.byteOffset, read.bytes.byteLength),
      ...read.version
    }
  })

  ipcMain.handle('media:saveCopy', (event, raw: unknown) => saveFileCopy(event, raw, transport))

  registerDragOutIpcHandlers(transport, remoteAddress)

  // Why here and not fs:saveDownloadedFile: these saves open in the folder used last (first
  // ~/Downloads), like every other Download in Figures, chat and the image viewer.
  ipcMain.handle('media:saveBytes', async (event, raw: unknown): Promise<SaveCopyResult> => {
    const parsed = saveBytesSchema.safeParse(raw)
    if (!parsed.success) {
      throw new Error('This download request is not valid.')
    }
    const destination = await chooseDownloadDestination(event.sender, parsed.data.suggestedName)
    if (!destination) {
      return { canceled: true }
    }
    await writeDownload(destination, { bytes: Buffer.from(parsed.data.bytes) })
    return { canceled: false, destinationPath: destination }
  })

  ipcMain.handle('media:readGrantedImage', async (event, raw: unknown) => {
    const parsed = grantedImageSchema.safeParse(raw)
    const image = parsed.success
      ? await readGrantedImage(event, parsed.data.mediaUrl, GRANTED_IMAGE_MAX_BYTES)
      : null
    if (!image) {
      throw new Error('This image can no longer be read. Open it again.')
    }
    return {
      bytes: new Uint8Array(image.bytes.buffer, image.bytes.byteOffset, image.bytes.byteLength),
      mimeType: image.mimeType
    }
  })

  ipcMain.handle('media:saveGrantedImage', async (event, raw: unknown): Promise<SaveCopyResult> => {
    const parsed = grantedImageSchema.safeParse(raw)
    const image = parsed.success
      ? await readGrantedImage(event, parsed.data.mediaUrl, GRANTED_IMAGE_MAX_BYTES)
      : null
    if (!parsed.success || !image) {
      throw new Error('This image can no longer be read. Open it again.')
    }
    const name = parsed.data.suggestedName ?? image.relativePath.split(/[\\/]/).at(-1) ?? 'image'
    const destination = await chooseDownloadDestination(event.sender, name)
    if (!destination) {
      return { canceled: true }
    }
    await writeDownload(destination, { bytes: image.bytes })
    return { canceled: false, destinationPath: destination }
  })
}
