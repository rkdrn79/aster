import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { ipcMain } from 'electron'
import { z } from 'zod'
import { parseHostAuthorityKey } from '../../shared/host-authority'
import type {
  ResearchSynctexFailure,
  ResearchSynctexPdfResult,
  ResearchSynctexRangesResult,
  ResearchSynctexRect,
  ResearchSynctexSourceResult,
  ResearchSynctexWorkspace
} from '../../preload/api/research-synctex-bridge'
import { isDescendantOrEqual } from '../ipc/filesystem-path-containment'
import { resolveLocalRequestPath } from '../ipc/local-file-access-resolution'
import { sharedRemoteFileCache } from '../media/remote-file-store'
import {
  isWorktreeRelativeMediaPath,
  runtimeEnvironmentMediaTransport
} from '../media/remote-media-ipc'
import type { RemoteMediaTransport } from '../media/remote-media-reader'
import { mainProcessState } from '../startup/main-process-state'
import { readResearchDocument } from './research-repository'
import { parseSynctex, type SynctexDocument } from './research-synctex'
import {
  COMPILE_IN_ASTER,
  MAX_SYNCTEX_TEXT_BYTES,
  lookupSynctexPdf,
  lookupSynctexRanges,
  lookupSynctexSource,
  synctexErrorResult,
  type SynctexMap
} from './research-synctex-lookup'
import { createRemoteSynctexReader, type RemoteSynctexReader } from './research-synctex-remote'

const filePath = z.string().min(1).max(4096)
// Either an Experiment on this computer (older callers) or a project's workspace, never both.
const pdfTarget = {
  experimentId: z.string().uuid().optional(),
  workspace: z
    .object({
      hostId: z.string().min(1).max(512),
      workspaceId: z.string().min(1).max(512),
      workspacePath: filePath
    })
    .strict()
    .optional(),
  pdfPath: filePath,
  mainSourcePath: filePath.optional()
}
const oneOwner = (target: { experimentId?: string; workspace?: unknown }): boolean =>
  (target.experimentId === undefined) !== (target.workspace === undefined)
const ownerMessage = { message: 'Name either an Experiment or a workspace.' }
const pageNumber = z.number().int().min(1).max(100_000)
const coordinate = z.number().finite()
const sourceAtSchema = z
  .object({ ...pdfTarget, pageNumber, x: coordinate, y: coordinate })
  .strict()
  .refine(oneOwner, ownerMessage)
const rangesSchema = z
  .object({
    ...pdfTarget,
    pageNumber,
    rects: z
      .array(
        z.object({ x: coordinate, y: coordinate, width: coordinate, height: coordinate }).strict()
      )
      .min(1)
      .max(400)
  })
  .strict()
  .refine(oneOwner, ownerMessage)
const pdfAtSchema = z
  .object({ ...pdfTarget, sourcePath: filePath, line: z.number().int().min(1).max(10_000_000) })
  .strict()
  .refine(oneOwner, ownerMessage)

type PdfTarget = {
  experimentId?: string
  workspace?: ResearchSynctexWorkspace
  pdfPath: string
  mainSourcePath?: string
}

// One parsed file per PDF; a recompile changes its mtime and replaces it.
const parsed = new Map<string, { mtimeMs: number; document: SynctexDocument }>()

function isWorkspaceRelative(path: string, extension: string): boolean {
  return (
    !isAbsolute(path) &&
    !path.split(/[\\/]/).includes('..') &&
    extname(path).toLowerCase() === extension
  )
}

async function readSynctex(path: string, mtimeMs: number): Promise<SynctexDocument> {
  const cached = parsed.get(path)
  if (cached?.mtimeMs === mtimeMs) {
    return cached.document
  }
  const text = gunzipSync(await readFile(path), {
    maxOutputLength: MAX_SYNCTEX_TEXT_BYTES
  }).toString('utf8')
  const document = parseSynctex(text)
  parsed.set(path, { mtimeMs, document })
  return document
}

/** The parsed SyncTeX map Aster's build left beside a PDF in a workspace on this computer. */
async function openLocalSynctex(
  workspacePath: string,
  pdfPath: string
): Promise<SynctexMap | ResearchSynctexFailure> {
  const store = mainProcessState.store
  if (!store) {
    return { status: 'error', message: 'Workspace storage is not ready. Try again after startup.' }
  }
  if (!isWorkspaceRelative(pdfPath, '.pdf')) {
    return { status: 'error', message: 'The PDF must be inside the Experiment workspace.' }
  }
  const access = { kind: 'research-workspace', workspacePath }
  const workspace = await resolveLocalRequestPath(workspacePath, access, store, 'read')
  const pdf = await resolveLocalRequestPath(resolve(workspacePath, pdfPath), access, store, 'read')
  const synctex = `${pdf.slice(0, -extname(pdf).length)}.synctex.gz`
  if (!isDescendantOrEqual(pdf, workspace) || !isDescendantOrEqual(synctex, workspace)) {
    return { status: 'error', message: 'The PDF must be inside the Experiment workspace.' }
  }
  const [pdfStat, synctexStat] = await Promise.all([stat(pdf), stat(synctex).catch(() => null)])
  // Why the second: a PDF rebuilt by another tool leaves an older map that points elsewhere.
  if (!synctexStat || synctexStat.mtimeMs + 1000 < pdfStat.mtimeMs) {
    return COMPILE_IN_ASTER
  }
  const document = await readSynctex(synctex, synctexStat.mtimeMs)
  // Tectonic records real paths, while the workspace may be registered through a symlink.
  const realWorkspace = await realpath(workspace)
  return {
    document,
    texPath: async (input) => {
      const path = relative(realWorkspace, await realpath(input).catch(() => input))
      if (!path || path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path)) {
        return null
      }
      return extname(path).toLowerCase() === '.tex' ? path.split(sep).join('/') : null
    },
    inputsOf: async (sourcePath) => {
      const source = await resolveLocalRequestPath(
        resolve(workspacePath, sourcePath),
        access,
        store,
        'read'
      )
      const realSource = await realpath(source).catch(() => null)
      const inputs = new Set<number>()
      for (const [tag, input] of document.inputs) {
        if (realSource && (await realpath(input).catch(() => input)) === realSource) {
          inputs.add(tag)
        }
      }
      return inputs
    },
    changedSinceBuild: async (input) => {
      const changed = await stat(input).catch(() => null)
      return !changed || changed.mtimeMs > synctexStat.mtimeMs + 1000
    }
  }
}

/** The map beside the PDF on whichever host holds it; `knownFiles` are .tex paths it may record. */
async function openSynctex(
  target: PdfTarget,
  knownFiles: readonly string[],
  remote: RemoteSynctexReader
): Promise<SynctexMap | ResearchSynctexFailure> {
  if (target.experimentId !== undefined) {
    const document = await readResearchDocument()
    const experiment = document.experiments.find((record) => record.id === target.experimentId)
    const authority = experiment ? parseHostAuthorityKey(experiment.hostId) : null
    if (!experiment || authority?.endpoint.kind !== 'self' || authority.at !== 'local') {
      return { status: 'unavailable', message: 'SyncTeX works for local workspaces only.' }
    }
    return openLocalSynctex(experiment.workspacePath, target.pdfPath)
  }
  const workspace = target.workspace
  const authority = parseHostAuthorityKey(workspace?.hostId)
  if (!workspace || authority?.at !== 'local') {
    return {
      status: 'unavailable',
      message: 'Connect the project through an Aster server to link the PDF with the TeX.'
    }
  }
  if (authority.endpoint.kind === 'self') {
    return openLocalSynctex(workspace.workspacePath, target.pdfPath)
  }
  if (
    !isWorktreeRelativeMediaPath(target.pdfPath) ||
    !isWorkspaceRelative(target.pdfPath, '.pdf')
  ) {
    return { status: 'error', message: 'The PDF must be inside the project.' }
  }
  const { workspaceId } = workspace
  return remote.open(
    {
      environmentId: authority.endpoint.environmentId,
      worktree: workspaceId.startsWith('id:') ? workspaceId : `id:${workspaceId}`,
      rootPath: workspace.workspacePath
    },
    target.pdfPath,
    knownFiles
  )
}

function knownTexFiles(...paths: (string | undefined)[]): string[] {
  return paths.filter((path): path is string => !!path && isWorkspaceRelative(path, '.tex'))
}

async function findSource(
  params: PdfTarget & { pageNumber: number; x: number; y: number },
  remote: RemoteSynctexReader
): Promise<ResearchSynctexSourceResult> {
  try {
    const map = await openSynctex(params, knownTexFiles(params.mainSourcePath), remote)
    return 'status' in map
      ? map
      : await lookupSynctexSource(map, params.pageNumber, params.x, params.y)
  } catch (error) {
    return synctexErrorResult(error)
  }
}

async function findRanges(
  params: PdfTarget & { pageNumber: number; rects: ResearchSynctexRect[] },
  remote: RemoteSynctexReader
): Promise<ResearchSynctexRangesResult> {
  try {
    const map = await openSynctex(params, knownTexFiles(params.mainSourcePath), remote)
    return 'status' in map ? map : await lookupSynctexRanges(map, params.pageNumber, params.rects)
  } catch (error) {
    return synctexErrorResult(error)
  }
}

async function findPdf(
  params: PdfTarget & { sourcePath: string; line: number },
  remote: RemoteSynctexReader
): Promise<ResearchSynctexPdfResult> {
  try {
    const known = knownTexFiles(params.sourcePath, params.mainSourcePath)
    const map = await openSynctex(params, known, remote)
    if ('status' in map) {
      return map
    }
    if (!isWorkspaceRelative(params.sourcePath, '.tex')) {
      return { status: 'error', message: 'The TeX file must be inside the Experiment workspace.' }
    }
    return await lookupSynctexPdf(map, params.sourcePath, params.line)
  } catch (error) {
    return synctexErrorResult(error)
  }
}

/** PDF ↔ TeX lookups for Writing, on this computer or on a project's paired server. */
export function registerResearchSynctexIpcHandlers(
  transport: RemoteMediaTransport = runtimeEnvironmentMediaTransport()
): void {
  const remote = createRemoteSynctexReader({ transport, cache: sharedRemoteFileCache })
  ipcMain.handle('researchSynctex:sourceAt', (_event, input: unknown) =>
    findSource(sourceAtSchema.parse(input), remote)
  )
  ipcMain.handle('researchSynctex:sourceRanges', (_event, input: unknown) =>
    findRanges(rangesSchema.parse(input), remote)
  )
  ipcMain.handle('researchSynctex:pdfAt', (_event, input: unknown) =>
    findPdf(pdfAtSchema.parse(input), remote)
  )
}
