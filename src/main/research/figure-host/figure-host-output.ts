// What the host writes for a figure, in the files and sidecar shape the desktop writes, so
// `figures preview`, the phone and the desktop read it unchanged: the PNGs in the cache folder,
// the raster draft PDF beside the scene, and the sidecar last (the harness waits on it), marked
// `renderer: 'host'` and `pdf: 'raster-draft'`. Also the person's hand edits put back on a scene
// an agent wrote, as the desktop does before it renders.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  figureFilePaths,
  figurePreviewPaths,
  type FigureElement
} from '../../../research-harness/research-figures-model.mjs'
import {
  applyPersonEdits,
  parsePersonEdits
} from '../../../research-harness/research-figures-person-edits.mjs'
import type { FigureHostFailureKind } from './figure-host-errors'
import {
  ensureFigureCacheIgnored,
  readJsonFile,
  writeFileWhole,
  type HostFigureProject
} from './figure-host-files'
import { desktopRendered } from './figure-host-policy'
import type { FigureHostRender } from './figure-host-render'

export type HostFigure = { folder: string; slug: string }

export type HostFigureFailure = {
  sceneSha256: string
  message: string
  kind: FigureHostFailureKind
  retryable: boolean
  requestId?: string
}

export function sceneSha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function sidecarPath(project: HostFigureProject, slug: string): string {
  return join(project.root, figurePreviewPaths(project.recordRoot, slug).sidecar)
}

export async function readHostSidecar(
  project: HostFigureProject,
  slug: string
): Promise<Record<string, unknown> | null> {
  const value = await readJsonFile(sidecarPath(project, slug))
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : null
}

/**
 * Writes one render. Returns 'desktop' and writes nothing when the desktop rendered this version
 * meanwhile: its render has the vector PDF, so the host's draft must not replace it.
 */
export async function writeHostPreview(
  project: HostFigureProject,
  figure: HostFigure,
  hash: string,
  rendered: FigureHostRender,
  now: Date = new Date()
): Promise<'written' | 'desktop'> {
  if (desktopRendered(await readHostSidecar(project, figure.slug), hash)) {
    return 'desktop'
  }
  const paths = figurePreviewPaths(project.recordRoot, figure.slug)
  const at = (relative: string): string => join(project.root, relative)
  await ensureFigureCacheIgnored(project)
  await writeFileWhole(at(paths.png), rendered.png)
  await writeFileWhole(at(paths.print), rendered.print)
  if (rendered.lint) {
    await writeFileWhole(at(paths.lint), rendered.lint.png)
  }
  const files = figureFilePaths(figure.folder, figure.slug)
  await writeFileWhole(at(files.pdf), rendered.pdf)
  const sidecar = {
    scene: files.scene,
    sceneSha256: hash,
    widthPx: rendered.widthPx,
    heightPx: rendered.heightPx,
    renderedAt: now.toISOString(),
    print: paths.print,
    printDpi: rendered.printDpi,
    ...(rendered.lint ? { lint: paths.lint, lintFindings: rendered.lint.count } : {}),
    renderer: 'host',
    // Why said: the PDF beside the scene is this preview as one picture, not the vector print.
    pdf: 'raster-draft'
  }
  await writeFileWhole(sidecarPath(project, figure.slug), `${JSON.stringify(sidecar, null, 2)}\n`)
  return 'written'
}

/**
 * Says in the sidecar why this version could not be drawn, keeping what is there of the last good
 * preview, so a waiting `figures preview` tells the agent at once instead of waiting it out.
 */
export async function writeHostFailure(
  project: HostFigureProject,
  figure: HostFigure,
  failure: HostFigureFailure,
  now: Date = new Date()
): Promise<void> {
  const previous = await readHostSidecar(project, figure.slug)
  await ensureFigureCacheIgnored(project)
  const next = {
    scene: figureFilePaths(figure.folder, figure.slug).scene,
    ...previous,
    failure: { ...failure, renderer: 'host', at: now.toISOString() }
  }
  await writeFileWhole(sidecarPath(project, figure.slug), `${JSON.stringify(next, null, 2)}\n`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isFigureElement(value: unknown): value is FigureElement {
  return isRecord(value) && typeof value.id === 'string' && typeof value.type === 'string'
}

/**
 * Puts the person's hand edits back on what an agent wrote and saves the scene, unless it changed
 * again meanwhile (the agent is still writing: the next look renders that). Returns the text the
 * render should draw: the file as it is now.
 */
export async function keepHostPersonEdits(
  project: HostFigureProject,
  figure: HostFigure,
  text: string
): Promise<string> {
  const files = figureFilePaths(figure.folder, figure.slug)
  const ledger = parsePersonEdits(await readJsonFile(join(project.root, files.edits)))
  if (!ledger.edits.length) {
    return text
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return text
  }
  const elements = isRecord(raw) && Array.isArray(raw.elements) ? raw.elements : null
  if (!isRecord(raw) || !elements?.every(isFigureElement)) {
    return text
  }
  const scene = { elements, files: isRecord(raw.files) ? raw.files : {} }
  if (!applyPersonEdits(scene, ledger).changed) {
    return text
  }
  const next = `${JSON.stringify(
    {
      ...raw,
      elements: scene.elements,
      ...(Object.keys(scene.files).length || 'files' in raw ? { files: scene.files } : {})
    },
    null,
    2
  )}\n`
  const scenePath = join(project.root, files.scene)
  if ((await readFile(scenePath, 'utf8').catch(() => null)) !== text) {
    return text
  }
  await writeFileWhole(scenePath, next)
  return next
}
