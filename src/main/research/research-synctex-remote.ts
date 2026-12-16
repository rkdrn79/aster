/**
 * SyncTeX for a project on a paired Aster server: the map its build left beside the PDF is read
 * through the server's ordinary file reads and parsed here, so no server needs a SyncTeX method.
 */
import { posix } from 'node:path'
import { gunzipSync } from 'node:zlib'
import type { ResearchSynctexFailure } from '../../preload/api/research-synctex-bridge'
import { isWindowsAbsolutePathLike } from '../../shared/cross-platform-path'
import type { RemoteFileCache, RemoteFileVersion } from '../media/remote-file-cache'
import { readRemoteFile } from '../media/remote-file-read'
import {
  RemoteRuntimeCallError,
  type RemoteMediaAddress,
  type RemoteMediaTransport
} from '../media/remote-media-reader'
import { parseSynctex, type SynctexDocument } from './research-synctex'
import {
  COMPILE_IN_ASTER,
  MAX_SYNCTEX_TEXT_BYTES,
  SynctexServerOfflineError,
  type SynctexMap
} from './research-synctex-lookup'

/** The gzip as the server holds it; a paper's is well under 1 MB. */
export const MAX_REMOTE_SYNCTEX_BYTES = 16 * 1024 * 1024
// Why a few: each is one manuscript's parsed map; switching papers should not re-read them all.
const PARSED_MAPS_KEPT = 4

/** A project on a paired server, addressed as its `files.*` methods expect. */
export type RemoteSynctexProject = {
  environmentId: string
  worktree: string
  /** The project folder as registered on the server, the base of the paths its build recorded. */
  rootPath: string
}

function insideRelative(root: string, path: string): string | null {
  const relative = posix.relative(root, path)
  return relative && relative !== '..' && !relative.startsWith('../') && !posix.isAbsolute(relative)
    ? relative
    : null
}

function projectRelative(path: string): string | null {
  const normalized = posix.normalize(path)
  return normalized === '.' || posix.isAbsolute(normalized) || normalized.startsWith('../')
    ? null
    : normalized
}

/**
 * Project-relative paths for the absolute host paths a server build recorded. The build records
 * the project's real folder, while the project may be registered through a symlink; a recorded
 * input ending in a file known to be in the project (the main .tex) then names that real folder.
 */
export function hostProjectPathMapper(
  rootPath: string,
  recordedInputs: Iterable<string>,
  knownFiles: readonly string[]
): (input: string) => string | null {
  // Why: a Windows host records `C:\…`; posix path math works once both sides use `/`.
  const slashed = isWindowsAbsolutePathLike(rootPath)
    ? (path: string) => posix.normalize(path.replaceAll('\\', '/'))
    : (path: string) => posix.normalize(path)
  const roots = [slashed(rootPath)]
  const inputs = [...recordedInputs].filter(Boolean).map(slashed)
  for (const known of knownFiles) {
    const file = projectRelative(slashed(known))
    // The outermost match: a same-named file deeper in the project must not move the root.
    const real = file
      ? inputs
          .filter((input) => input.endsWith(`/${file}`))
          .map((input) => input.slice(0, -file.length - 1) || '/')
          .sort((a, b) => a.length - b.length)[0]
      : undefined
    if (real && !roots.includes(real)) {
      roots.push(real)
    }
  }
  return (input) => {
    if (!input) {
      return null
    }
    const path = slashed(input)
    for (const root of roots) {
      const relative = insideRelative(root, path)
      if (relative) {
        return relative
      }
    }
    return null
  }
}

function isFileStat(value: unknown): value is RemoteFileVersion & { isDirectory: boolean } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'size' in value &&
    typeof value.size === 'number' &&
    'mtime' in value &&
    typeof value.mtime === 'number' &&
    'isDirectory' in value &&
    value.isDirectory === false
  )
}

export type RemoteSynctexReader = {
  /** The map beside a workspace-relative PDF; `knownFiles` are project .tex paths it may record. */
  open: (
    project: RemoteSynctexProject,
    pdfPath: string,
    knownFiles: readonly string[]
  ) => Promise<SynctexMap | ResearchSynctexFailure>
}

export function createRemoteSynctexReader({
  transport,
  cache
}: {
  transport: RemoteMediaTransport
  cache: () => RemoteFileCache | null
}): RemoteSynctexReader {
  const parsed = new Map<string, RemoteFileVersion & { document: SynctexDocument }>()
  // Why: only a call that got no answer means the server is out of reach; a refusal is its reply.
  const call: RemoteMediaTransport = async (address, method, params) => {
    try {
      return await transport(address, method, params)
    } catch (error) {
      throw error instanceof RemoteRuntimeCallError ? error : new SynctexServerOfflineError(error)
    }
  }
  /** The file's version; null when the server has no such file. */
  const stat = async (address: RemoteMediaAddress): Promise<RemoteFileVersion | null> => {
    try {
      const snapshot = await call(address, 'files.stat', {
        worktree: address.worktree,
        relativePath: address.relativePath
      })
      return isFileStat(snapshot) ? { size: snapshot.size, mtime: snapshot.mtime } : null
    } catch (error) {
      if (!(error instanceof RemoteRuntimeCallError)) {
        throw error
      }
      if (error.code === 'method_not_found') {
        throw new Error('Update the Aster server to link the PDF with the TeX.')
      }
      return null
    }
  }
  const readDocument = async (
    address: RemoteMediaAddress,
    version: RemoteFileVersion
  ): Promise<SynctexDocument> => {
    const key = JSON.stringify([address.environmentId, address.worktree, address.relativePath])
    const kept = parsed.get(key)
    if (kept?.size === version.size && kept.mtime === version.mtime) {
      return kept.document
    }
    const read = await readRemoteFile(address, call, {
      cache: cache(),
      maxBytes: MAX_REMOTE_SYNCTEX_BYTES,
      knownVersion: version,
      verifyBeforeReturn: true
    })
    const text = gunzipSync(read.bytes, { maxOutputLength: MAX_SYNCTEX_TEXT_BYTES }).toString(
      'utf8'
    )
    const document = parseSynctex(text)
    parsed.delete(key)
    parsed.set(key, { ...read.version, document })
    for (const oldest of parsed.keys()) {
      if (parsed.size <= PARSED_MAPS_KEPT) {
        break
      }
      parsed.delete(oldest)
    }
    return document
  }

  return {
    open: async (project, pdfPath, knownFiles) => {
      const at = (relativePath: string): RemoteMediaAddress => ({
        environmentId: project.environmentId,
        worktree: project.worktree,
        relativePath
      })
      const mapPath = `${pdfPath.slice(0, -posix.extname(pdfPath).length)}.synctex.gz`
      const [pdf, built] = await Promise.all([stat(at(pdfPath)), stat(at(mapPath))])
      // Why the second: a PDF rebuilt by another tool leaves an older map that points elsewhere.
      if (!pdf || !built || built.mtime + 1000 < pdf.mtime) {
        return COMPILE_IN_ASTER
      }
      if (built.size > MAX_REMOTE_SYNCTEX_BYTES) {
        return { status: 'unavailable', message: 'This PDF is too large to link with its TeX.' }
      }
      const document = await readDocument(at(mapPath), built)
      const toProject = hostProjectPathMapper(
        project.rootPath,
        document.inputs.values(),
        knownFiles
      )
      return {
        document,
        texPath: async (input) => {
          const path = toProject(input)
          return path && posix.extname(path).toLowerCase() === '.tex' ? path : null
        },
        inputsOf: async (sourcePath) => {
          const wanted = projectRelative(sourcePath)
          const tags = new Set<number>()
          for (const [tag, input] of document.inputs) {
            if (wanted && toProject(input) === wanted) {
              tags.add(tag)
            }
          }
          return tags
        },
        changedSinceBuild: async (_input, sourcePath) => {
          const now = await stat(at(sourcePath)).catch(() => null)
          return !now || now.mtime > built.mtime + 1000
        }
      }
    }
  }
}
