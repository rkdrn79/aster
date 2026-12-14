import {
  FIGURE_SCENE_EXTENSION,
  isFigureSlug
} from '../../../../research-harness/research-figures-model.mjs'
import { figuresWantingCritic } from './research-figure-careful'
import type { FigureTarget } from './research-figures-export'
import {
  deleteProjectPath,
  listProjectDirectory,
  projectFileSignature,
  readProjectText,
  type ProjectFileOwner
} from './research-project-files'

/** An art director asked for longer ago than this, while Aster was away, is left unstarted. */
const WANTED_CRITIC_FRESH_MS = 60 * 60_000
const REQUEST_SUFFIX = '.request.json'
const CRITIC_REQUEST_SUFFIX = '.critic-request.json'

export type FigureRenderRequest = {
  target: FigureTarget
  priority: number
  delayMs?: number
  /** The `figures preview` call waiting on this render; Aster names it in a failure. */
  requestId?: string
}

/** A figure whose art director the agent asked for (`figures careful --review`). */
export type FigureCriticRequest = { owner: ProjectFileOwner; folder: string; slug: string }

/** What a harness leaves requests for: a project the background watch looks after. */
export type RequestProject = {
  owner: ProjectFileOwner
  recordRoot: string | null
  folders: string[] | null
  /** Each scene file's last seen signature, by project-relative path. */
  scenes: Map<string, string>
  criticsScanned: boolean
}

export type RequestHandlers = {
  render: (request: FigureRenderRequest) => void
  critic?: (request: FigureCriticRequest) => void
  /** False once this watch stopped (another window leads): a request is then left for that window. */
  active?: () => boolean
}

async function readJson(owner: ProjectFileOwner, path: string): Promise<unknown> {
  try {
    return JSON.parse(await readProjectText(owner, path))
  } catch {
    return null
  }
}

/** The `id` a `figures preview` request carries, or undefined (an older harness has none). */
async function requestId(owner: ProjectFileOwner, path: string): Promise<string | undefined> {
  const value = await readJson(owner, path)
  const id = value && typeof value === 'object' ? Reflect.get(value, 'id') : undefined
  return typeof id === 'string' && /^[0-9a-f]{1,32}$/.test(id) ? id : undefined
}

/** One `figures careful --review` ask: hands the figure to the art director starter. */
async function takeCriticRequest(
  project: RequestProject,
  path: string,
  handlers: RequestHandlers
): Promise<void> {
  const value = await readJson(project.owner, path)
  if (handlers.active?.() === false) {
    return
  }
  await deleteProjectPath(project.owner, path).catch(() => undefined)
  const slug = value && typeof value === 'object' ? Reflect.get(value, 'slug') : null
  const scene = value && typeof value === 'object' ? Reflect.get(value, 'scene') : null
  if (typeof slug !== 'string' || typeof scene !== 'string' || !isFigureSlug(slug)) {
    return
  }
  const folder = scene.slice(0, Math.max(0, scene.lastIndexOf('/')))
  // Why only these folders: the ask names a path, and the app only opens chats for figures it lists.
  if (project.folders?.includes(folder)) {
    handlers.critic?.({ owner: project.owner, folder, slug })
  }
}

/**
 * Answers what a harness left in the cache folder: `figures preview` asked for a render (first),
 * `figures careful --review` for an art director. Returns whether a render was asked for.
 */
export async function takeFigureRequests(
  project: RequestProject,
  handlers: RequestHandlers
): Promise<boolean> {
  const cache = `${project.recordRoot}/cache/figures`
  const entries = (await listProjectDirectory(project.owner, cache)) ?? []
  let found = false
  for (const entry of entries) {
    if (entry.isDirectory) {
      continue
    }
    if (entry.name.endsWith(CRITIC_REQUEST_SUFFIX)) {
      await takeCriticRequest(project, `${cache}/${entry.name}`, handlers)
      continue
    }
    const slug = entry.name.slice(0, -REQUEST_SUFFIX.length)
    if (!entry.name.endsWith(REQUEST_SUFFIX) || !isFigureSlug(slug)) {
      continue
    }
    const path = [...project.scenes.keys()].find((scene) =>
      scene.endsWith(`/${slug}${FIGURE_SCENE_EXTENSION}`)
    )
    if (!path) {
      // Why kept: a scene this project has not been looked over for yet; the next look finds it.
      continue
    }
    const id = await requestId(project.owner, `${cache}/${entry.name}`)
    if (handlers.active?.() === false) {
      return found
    }
    await deleteProjectPath(project.owner, `${cache}/${entry.name}`).catch(() => undefined)
    // Why the signature now: this render reads the scene as it is, so the next look must not
    // queue the same version again (for a big scene on a server that is a whole read).
    const { signature } = await projectFileSignature(project.owner, path).catch(() => ({
      signature: null
    }))
    if (signature !== null) {
      project.scenes.set(path, signature)
    }
    found = true
    handlers.render({
      target: { owner: project.owner, folder: path.slice(0, path.lastIndexOf('/')), slug },
      priority: 2,
      delayMs: 0,
      ...(id === undefined ? {} : { requestId: id })
    })
  }
  return found
}

/** Once per project: art directors asked for while Aster was not running or connected. */
export async function scanWantedCritics(
  project: RequestProject,
  handlers: RequestHandlers
): Promise<void> {
  if (project.criticsScanned || !handlers.critic) {
    return
  }
  project.criticsScanned = true
  for (const folder of project.folders ?? []) {
    for (const slug of await figuresWantingCritic(project.owner, folder, {
      newerThanMs: WANTED_CRITIC_FRESH_MS
    }).catch(() => [])) {
      if (handlers.active?.() !== false) {
        handlers.critic({ owner: project.owner, folder, slug })
      }
    }
  }
}
