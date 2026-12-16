// A folder downloaded as one zip: the limits and the leave-out rules both ends share. The host
// (files.archive) and the client-side fallback for older servers must skip and refuse the same things.

/** A zip is refused past this much source data, so one save stays quick and fits one disk. */
export const FOLDER_ARCHIVE_MAX_BYTES = 2 * 1024 * 1024 * 1024
/** Under the 65,535 entries a plain zip directory can name. */
export const FOLDER_ARCHIVE_MAX_ENTRIES = 50_000
/** One reply carries at most this many zip bytes; the same size as a single-file download read. */
export const FOLDER_ARCHIVE_CHUNK_BYTES = 384 * 1024
/** A host drops an archive nobody has asked about for this long. */
export const FOLDER_ARCHIVE_IDLE_MS = 90_000
/** A host serves this many archives at once. */
export const FOLDER_ARCHIVE_MAX_SESSIONS = 3

/** Folders left out of a zip unless asked for: version history, installed packages, virtualenvs. */
const HEAVY_FOLDER_NAMES: ReadonlySet<string> = new Set(['.git', 'node_modules', '.venv', 'venv'])
/** A folder holding this file is a Python virtualenv, whatever it is called. */
const VENV_MARKER_FILE = 'pyvenv.cfg'

export function isHeavyArchiveFolderName(name: string): boolean {
  return HEAVY_FOLDER_NAMES.has(name)
}

/** True for a folder (not the one being zipped) whose children say it is a virtualenv. */
export function isVirtualenvArchiveFolder(childNames: readonly string[]): boolean {
  return childNames.includes(VENV_MARKER_FILE)
}

/** Already compressed, so deflating them again costs time and gains nothing. */
export function archiveStoresRaw(name: string): boolean {
  return /\.(png|jpe?g|gif|webp|avif|heic|pdf|zip|gz|tgz|bz2|xz|zst|7z|mp3|mp4|m4a|mov|mkv|webm|safetensors|pt|pth|ckpt|npz)$/i.test(
    name
  )
}

export type FolderArchiveSkipped = {
  /** Folders left out (paths inside the zipped folder), at most MAX_LISTED. */
  folders: string[]
  /** How many folders were left out in all. */
  folderCount: number
  /** Links that point outside the folder, or nowhere. */
  links: number
  /** Files that could not be read. */
  unreadable: number
  /** Sockets, devices and the like. */
  special: number
}

export const FOLDER_ARCHIVE_MAX_LISTED = 12

export function emptyArchiveSkipped(): FolderArchiveSkipped {
  return { folders: [], folderCount: 0, links: 0, unreadable: 0, special: 0 }
}

export function noteSkippedFolder(skipped: FolderArchiveSkipped, relativePath: string): void {
  skipped.folderCount += 1
  if (skipped.folders.length < FOLDER_ARCHIVE_MAX_LISTED) {
    skipped.folders.push(relativePath)
  }
}

export function archiveSkippedAnything(skipped: FolderArchiveSkipped): boolean {
  return skipped.folderCount + skipped.links + skipped.unreadable + skipped.special > 0
}

export type FolderArchiveStart = {
  /** Absent on the first call; the host names the archive and every later call repeats it. */
  archiveId?: string
  /** `''` is the project root. */
  relativePath: string
  /** Put `.git`, `node_modules` and virtualenvs in too. */
  includeHeavy?: boolean
  /** The offset of the next byte wanted: an acknowledgement of everything before it. */
  offset?: number
  /** Drop the archive; nothing more is wanted. */
  cancel?: boolean
}

export type FolderArchiveChunk = {
  archiveId: string
  /** The zip's name for the folder, the archive's one top-level entry. */
  folderName: string
  offset: number
  contentBase64: string
  bytesRead: number
  eof: boolean
  filesDone: number
  filesTotal: number
  sourceBytesDone: number
  sourceBytesTotal: number
  /** What was left out; on the first and the last chunk. */
  skipped: FolderArchiveSkipped | null
}

export type FolderArchiveRefusal =
  | { kind: 'too-large'; totalBytes: number; maxBytes: number; atLeast: boolean }
  | { kind: 'too-many-files'; count: number; maxEntries: number }
  | { kind: 'expired' }
  | { kind: 'busy' }
  | { kind: 'not-a-folder' }

/** The messages a host's refusals travel as (an RPC failure carries only a message). */
export function folderArchiveRefusalMessage(refusal: FolderArchiveRefusal): string {
  switch (refusal.kind) {
    case 'too-large':
      return `folder_archive_too_large:${refusal.totalBytes}:${refusal.maxBytes}:${refusal.atLeast ? 1 : 0}`
    case 'too-many-files':
      return `folder_archive_too_many_files:${refusal.count}:${refusal.maxEntries}`
    case 'expired':
      return 'folder_archive_expired'
    case 'busy':
      return 'folder_archive_busy'
    case 'not-a-folder':
      return 'folder_archive_not_a_folder'
  }
}

export function parseFolderArchiveRefusal(message: string): FolderArchiveRefusal | null {
  const parts = message.split(':')
  const number = (index: number): number => Number(parts[index])
  switch (parts[0]) {
    case 'folder_archive_too_large':
      return {
        kind: 'too-large',
        totalBytes: number(1),
        maxBytes: number(2),
        atLeast: parts[3] === '1'
      }
    case 'folder_archive_too_many_files':
      return { kind: 'too-many-files', count: number(1), maxEntries: number(2) }
    case 'folder_archive_expired':
      return { kind: 'expired' }
    case 'folder_archive_busy':
      return { kind: 'busy' }
    case 'folder_archive_not_a_folder':
      return { kind: 'not-a-folder' }
    default:
      return null
  }
}

/** The name a zip of this folder is saved under; the project root has the project's own name. */
export function folderArchiveFileName(folderName: string, includeHeavy: boolean): string {
  const base = folderName.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'folder'
  return `${base}${includeHeavy ? '-full' : ''}.zip`
}
