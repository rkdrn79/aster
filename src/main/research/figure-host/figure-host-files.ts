// The project files the host's figure renderer reads and writes, on this host's own disk: the
// project's figure folders, the scene files, the `figures preview` requests left in the cache
// folder, and the two renderer stamps. Writes land whole (a temporary file renamed over).
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { figureWorkFolder } from '../../../research-harness/research-figures-locations.mjs'
import {
  FIGURE_SCENE_EXTENSION,
  figureHostRendererPath,
  figurePreviewPaths,
  figureRendererPath,
  figuresFolderFor,
  isFigureSlug
} from '../../../research-harness/research-figures-model.mjs'

export type HostFigureProject = {
  /** The project's folder on this host. */
  root: string
  /** `.aster`, or `research` in a project from before the layout change. */
  recordRoot: string
  /** Project-relative folders holding figure scenes: the working one and the paper's. */
  folders: string[]
}

export type HostFigureRequest = { slug: string; file: string; id?: string; requestedAt: number }
export type HostFigureScene = { folder: string; slug: string; path: string; signature: string }

const REQUEST_SUFFIX = '.request.json'
const CRITIC_REQUEST_SUFFIX = '.critic-request.json'

export async function readJsonFile(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return null
  }
}

function field(value: unknown, name: string): unknown {
  return value && typeof value === 'object' ? Reflect.get(value, name) : undefined
}

/** The figure folders of a research project at `root`, or null when it is not one. */
export async function findHostFigureProject(root: string): Promise<HostFigureProject | null> {
  for (const recordRoot of ['.aster', 'research']) {
    const catalog = await readJsonFile(join(root, recordRoot, 'project.json'))
    if (!catalog || typeof catalog !== 'object') {
      continue
    }
    const source = field(field(catalog, 'manuscript'), 'source')
    let paper = 'paper/figures'
    try {
      paper = figuresFolderFor(typeof source === 'string' ? source : 'paper/main.tex')
    } catch {
      paper = 'paper/figures'
    }
    const work = figureWorkFolder(recordRoot)
    return { root, recordRoot, folders: work === paper ? [work] : [work, paper] }
  }
  return null
}

/** Every figure scene in the project's figure folders, with a signature that moves on a write. */
export async function listHostFigureScenes(project: HostFigureProject): Promise<HostFigureScene[]> {
  const scenes: HostFigureScene[] = []
  for (const folder of project.folders) {
    const names = await readdir(join(project.root, folder)).catch(() => [])
    for (const name of names) {
      const slug = name.slice(0, -FIGURE_SCENE_EXTENSION.length)
      if (!name.endsWith(FIGURE_SCENE_EXTENSION) || !isFigureSlug(slug)) {
        continue
      }
      const path = `${folder}/${name}`
      const info = await stat(join(project.root, path)).catch(() => null)
      if (info?.isFile()) {
        scenes.push({ folder, slug, path, signature: `${info.mtimeMs}:${info.size}` })
      }
    }
  }
  return scenes
}

/** The `figures preview` requests waiting in the project's cache folder (not art director asks). */
export async function listHostFigureRequests(
  project: HostFigureProject
): Promise<HostFigureRequest[]> {
  const cache = join(project.root, figurePreviewPaths(project.recordRoot, 'x').directory)
  const names = await readdir(cache).catch(() => [])
  const requests: HostFigureRequest[] = []
  for (const name of names) {
    const slug = name.slice(0, -REQUEST_SUFFIX.length)
    if (!name.endsWith(REQUEST_SUFFIX) || name.endsWith(CRITIC_REQUEST_SUFFIX)) {
      continue
    }
    if (!isFigureSlug(slug)) {
      continue
    }
    const file = join(cache, name)
    const value = await readJsonFile(file)
    const id = field(value, 'id')
    const at = Date.parse(String(field(value, 'at') ?? ''))
    const requestedAt = Number.isFinite(at)
      ? at
      : ((await stat(file).catch(() => null))?.mtimeMs ?? Date.now())
    requests.push({
      slug,
      file,
      requestedAt,
      ...(typeof id === 'string' && /^[0-9a-f]{1,32}$/.test(id) ? { id } : {})
    })
  }
  return requests
}

/**
 * Takes a request so no other renderer answers it: renamed away first (the desktop deletes the
 * ones it takes), so exactly one of the two wins. False when the desktop took it first.
 */
export async function claimHostFigureRequest(request: HostFigureRequest): Promise<boolean> {
  const claimed = `${request.file}.host-${process.pid}-${randomBytes(3).toString('hex')}`
  try {
    await rename(request.file, claimed)
  } catch {
    return false
  }
  await unlink(claimed).catch(() => undefined)
  return true
}

/** Writes a whole file: a reader sees the old one or the new one, never half of it. */
export async function writeFileWhole(file: string, data: Uint8Array | string): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`
  try {
    await writeFile(temporary, data)
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true })
  }
}

/** Keeps the cache folder out of Git, as the desktop does. */
export async function ensureFigureCacheIgnored(project: HostFigureProject): Promise<void> {
  const directory = join(project.root, figurePreviewPaths(project.recordRoot, 'x').directory)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, '.gitignore'), '*\n', { flag: 'wx' }).catch(() => undefined)
}

/** When the desktop last stamped the project as rendering it (its `at`), or null. */
export async function readDesktopRendererStamp(project: HostFigureProject): Promise<unknown> {
  return field(await readJsonFile(join(project.root, figureRendererPath(project.recordRoot))), 'at')
}

/** Says in the project that this host can render its previews now (`figures preview` reads it). */
export async function writeHostRendererStamp(
  project: HostFigureProject,
  at: number,
  everyMs: number
): Promise<void> {
  await ensureFigureCacheIgnored(project)
  await writeFileWhole(
    join(project.root, figureHostRendererPath(project.recordRoot)),
    `${JSON.stringify({ renderer: 'aster-host', at: new Date(at).toISOString(), everyMs })}\n`
  )
}
