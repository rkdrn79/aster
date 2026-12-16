// Drag a project file out of Aster into Finder, Slack, Keynote or a browser tab. The page asks
// main to get a file ready (a copy in a private temp folder, so a Finder "move" never takes the
// project's own file) and later to start the native drag by the token it got back. Main drags only
// files it prepared itself for that window, so the page can never name a path to drag. A picture
// the page drew itself (the open figure's selection) comes as bytes and is written the same way.
import { copyFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { app, ipcMain, nativeImage, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { sanitizeLocalDownloadFilename } from '../local-download-filename'
import { resolveLocalFileRequestPath } from '../ipc/local-file-access-resolution'
import { mainProcessState } from '../startup/main-process-state'
import { readRemoteFile } from './remote-file-read'
import { sharedRemoteFileCache } from './remote-file-store'
import type { RemoteMediaAddress, RemoteMediaTransport } from './remote-media-reader'

/** A file this large is better saved with Download than dragged out of a window. */
export const DRAG_OUT_MAX_BYTES = 64 * 1024 * 1024
const MAX_GRANTS = 24
const STALE_MS = 30 * 60_000
const DRAG_FOLDER = 'aster-drag-out'
const ICON_WIDTH = 72
const TOO_LARGE = 'This file is too large to drag out. Use Download instead.'

const addressFields = {
  environmentId: z.string().min(1).max(256),
  worktree: z.string().min(1).max(512),
  relativePath: z.string().min(1).max(4096),
  expectedEnvironmentPairingRevision: z.number().int().nonnegative().optional()
}

const prepareSchema = z
  .object({
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('remote'), ...addressFields }).strict(),
      z
        .object({
          kind: z.literal('local'),
          filePath: z.string().min(1).max(4096),
          access: z.unknown().optional()
        })
        .strict()
    ]),
    suggestedName: z.string().min(1).max(255)
  })
  .strict()

const bytesSchema = z
  .object({
    bytes: z.instanceof(Uint8Array),
    suggestedName: z.string().min(1).max(255)
  })
  .strict()

const tokenSchema = z.string().uuid()

/** How the remote file IPC turns a request's address into a checked one (null when it is unsafe). */
export type RemoteAddressParser = (raw: {
  environmentId: string
  worktree: string
  relativePath: string
  expectedEnvironmentPairingRevision?: number
}) => RemoteMediaAddress | null

type Grant = {
  webContentsId: number
  folder: string
  file: string
  icon: Electron.NativeImage
}

const grants = new Map<string, Grant>()

function dragRoot(): string {
  return path.join(app.getPath('temp'), DRAG_FOLDER)
}

async function removeGrant(token: string): Promise<void> {
  const grant = grants.get(token)
  grants.delete(token)
  if (grant) {
    await rm(grant.folder, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** Drops folders from earlier runs and older drags, so nothing piles up in the temp folder. */
async function sweepStale(): Promise<void> {
  const held = new Set([...grants.values()].map((grant) => path.basename(grant.folder)))
  const names = await readdir(dragRoot()).then(
    (list) => list,
    () => []
  )
  const now = Date.now()
  await Promise.all(
    names.map(async (name) => {
      if (held.has(name)) {
        return
      }
      const entry = await stat(path.join(dragRoot(), name)).catch(() => null)
      if (entry && now - entry.mtimeMs > STALE_MS) {
        await rm(path.join(dragRoot(), name), { recursive: true, force: true }).catch(
          () => undefined
        )
      }
    })
  )
}

async function dragIcon(file: string): Promise<Electron.NativeImage> {
  const picture = nativeImage.createFromPath(file)
  if (!picture.isEmpty()) {
    return picture.resize({ width: ICON_WIDTH })
  }
  // Why: macOS refuses a drag with no picture; the file type's own icon stands in for a PDF.
  return app.getFileIcon(file, { size: 'normal' })
}

/**
 * Writes one file into its own private folder and keeps it for the window that asked; the token
 * is what the drag later starts from. The folder goes again when `write` fails.
 */
async function grantDragFile(
  event: Pick<IpcMainInvokeEvent, 'sender'>,
  suggestedName: string,
  write: (file: string) => Promise<void>
): Promise<{ token: string }> {
  const token = randomUUID()
  const folder = path.join(dragRoot(), token)
  const file = path.join(folder, sanitizeLocalDownloadFilename(suggestedName))
  await sweepStale()
  await mkdir(folder, { recursive: true })
  try {
    await write(file)
    const icon = await dragIcon(file)
    grants.set(token, { webContentsId: event.sender.id, folder, file, icon })
    // Why oldest first: a long session of hovering must not keep a copy of every thumbnail.
    for (const old of [...grants.keys()].slice(0, Math.max(0, grants.size - MAX_GRANTS))) {
      void removeGrant(old)
    }
    return { token }
  } catch (cause) {
    await rm(folder, { recursive: true, force: true }).catch(() => undefined)
    throw cause
  }
}

/** Gets one project file ready to drag and returns the token the drag starts from. */
export async function prepareDragFile(
  event: Pick<IpcMainInvokeEvent, 'sender'>,
  raw: unknown,
  transport: RemoteMediaTransport,
  remoteAddress: RemoteAddressParser
): Promise<{ token: string }> {
  const parsed = prepareSchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error('This drag request is not valid.')
  }
  const { source, suggestedName } = parsed.data
  return grantDragFile(event, suggestedName, async (file) => {
    if (source.kind === 'remote') {
      const { kind: _kind, ...rest } = source
      const address = remoteAddress(rest)
      if (!address) {
        throw new Error('Only files inside the workspace can be dragged out.')
      }
      const read = await readRemoteFile(address, transport, {
        cache: sharedRemoteFileCache(),
        maxBytes: DRAG_OUT_MAX_BYTES,
        verifyBeforeReturn: true
      })
      await writeFile(file, read.bytes)
      return
    }
    const store = mainProcessState.store
    if (!store) {
      throw new Error('Project storage is not ready. Try again after startup.')
    }
    const resolved = await resolveLocalFileRequestPath(source.filePath, source.access, store)
    const entry = await stat(resolved)
    if (entry.size > DRAG_OUT_MAX_BYTES) {
      throw new Error(TOO_LARGE)
    }
    await copyFile(resolved, file)
  })
}

/** Gets bytes the page made (a picture of the open figure) ready to drag, as a file of their own. */
export async function prepareDragBytes(
  event: Pick<IpcMainInvokeEvent, 'sender'>,
  raw: unknown
): Promise<{ token: string }> {
  const parsed = bytesSchema.safeParse(raw)
  if (!parsed.success || parsed.data.bytes.byteLength === 0) {
    throw new Error('This drag request is not valid.')
  }
  const { bytes, suggestedName } = parsed.data
  if (bytes.byteLength > DRAG_OUT_MAX_BYTES) {
    throw new Error(TOO_LARGE)
  }
  return grantDragFile(event, suggestedName, (file) => writeFile(file, bytes))
}

/** Starts the native drag of a file this window got ready; false when the token is not its own. */
export function startPreparedDrag(event: Pick<IpcMainEvent, 'sender'>, raw: unknown): boolean {
  const token = tokenSchema.safeParse(raw)
  const grant = token.success ? grants.get(token.data) : undefined
  if (!grant || grant.webContentsId !== event.sender.id) {
    return false
  }
  event.sender.startDrag({ file: grant.file, icon: grant.icon })
  return true
}

export function registerDragOutIpcHandlers(
  transport: RemoteMediaTransport,
  remoteAddress: RemoteAddressParser
): void {
  void rm(dragRoot(), { recursive: true, force: true }).catch(() => undefined)
  ipcMain.handle('media:prepareDragFile', (event, raw: unknown) =>
    prepareDragFile(event, raw, transport, remoteAddress)
  )
  ipcMain.handle('media:prepareDragBytes', (event, raw: unknown) => prepareDragBytes(event, raw))
  ipcMain.on('media:startDrag', (event, raw: unknown) => {
    startPreparedDrag(event, raw)
  })
  app.on('will-quit', () => {
    void rm(dragRoot(), { recursive: true, force: true }).catch(() => undefined)
  })
}
