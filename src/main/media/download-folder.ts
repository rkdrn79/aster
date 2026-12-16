import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import { sanitizeLocalDownloadFilename } from '../local-download-filename'

const REMEMBERED_FOLDER_FILE = 'download-folder.json'

function rememberedFolderFile(): string {
  return path.join(app.getPath('userData'), REMEMBERED_FOLDER_FILE)
}

async function isFolder(folder: string): Promise<boolean> {
  return stat(folder).then(
    (entry) => entry.isDirectory(),
    () => false
  )
}

/** Where the next save dialog opens: the folder of the last save, else ~/Downloads. */
export async function downloadFolder(): Promise<string> {
  try {
    const value: unknown = JSON.parse(await readFile(rememberedFolderFile(), 'utf8'))
    const folder =
      typeof value === 'object' && value !== null && 'folder' in value ? value.folder : null
    if (typeof folder === 'string' && path.isAbsolute(folder) && (await isFolder(folder))) {
      return folder
    }
  } catch {
    // No remembered folder yet.
  }
  return app.getPath('downloads')
}

export async function rememberDownloadFolder(destinationPath: string): Promise<void> {
  const file = rememberedFolderFile()
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify({ folder: path.dirname(destinationPath) }))
}

/**
 * The save dialog every download uses: it opens in the last folder saved to (first time
 * ~/Downloads) with `suggestedName`, and remembers the folder chosen. Null when cancelled.
 */
export async function chooseDownloadDestination(
  sender: WebContents,
  suggestedName: string
): Promise<string | null> {
  const defaultPath = path.join(
    await downloadFolder(),
    sanitizeLocalDownloadFilename(suggestedName)
  )
  const parent = BrowserWindow.fromWebContents(sender) ?? undefined
  const result = parent
    ? await dialog.showSaveDialog(parent, { defaultPath })
    : await dialog.showSaveDialog({ defaultPath })
  if (result.canceled || !result.filePath) {
    return null
  }
  await rememberDownloadFolder(result.filePath).catch(() => {})
  return result.filePath
}
