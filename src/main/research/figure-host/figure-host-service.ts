// The host's figure renderer: looks after every research project on this host the way the desktop's
// background renderer does (requests first, then scenes whose preview lags), but draws only what
// the desktop leaves (figure-host-policy), one render at a time, and stamps each project so
// `figures preview` knows a renderer is here even with the person's computer closed.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describeFigureHostError } from './figure-host-errors'
import {
  claimHostFigureRequest,
  findHostFigureProject,
  listHostFigureRequests,
  listHostFigureScenes,
  readDesktopRendererStamp,
  writeHostRendererStamp,
  type HostFigureProject
} from './figure-host-files'
import {
  keepHostPersonEdits,
  readHostSidecar,
  sceneSha256,
  writeHostFailure,
  writeHostPreview,
  type HostFigure
} from './figure-host-output'
import {
  HOST_STAMP_EVERY_MS,
  hostTakesRequest,
  knownHostFailure,
  stampFresh
} from './figure-host-policy'
import type { FigureHostRenderer } from './figure-host-renderer'

/** How often the service looks: requests every tick, scenes often while an agent is drawing. */
export const HOST_TICK_MS = 2000
const PROJECTS_EVERY_MS = 60_000
const SCENES_HOT_MS = 2000
const SCENES_COLD_MS = 15_000
const HOT_FOR_MS = 5 * 60_000
/** A render that failed for a reason that may pass is tried once more after this. */
const RETRY_MS = 15_000

type Watched = {
  project: HostFigureProject | null
  checkedAt: number
  scenes: Map<string, string>
  scenesAt: number
  hotUntil: number
  stampAt: number
}

type Job = {
  key: string
  project: HostFigureProject
  figure: HostFigure
  requestId?: string
  priority: number
  notBefore: number
  attempts: number
}

export type FigureHostServiceDeps = {
  /** Folders on this host that may hold research projects (its repos and worktrees). */
  projectRoots: () => readonly string[]
  renderer: FigureHostRenderer
  now?: () => number
  log?: (message: string) => void
}

export function createFigureHostService(deps: FigureHostServiceDeps) {
  const now = deps.now ?? Date.now
  const watched = new Map<string, Watched>()
  const jobs = new Map<string, Job>()
  let rootsAt = Number.NEGATIVE_INFINITY
  let looking = false
  let rendering: Promise<void> | null = null
  let stopped = false

  const desktopFresh = async (project: HostFigureProject): Promise<boolean> =>
    stampFresh(await readDesktopRendererStamp(project), now())

  const enqueue = (project: HostFigureProject, figure: HostFigure, extra: Partial<Job>): void => {
    const key = `${project.root}|${figure.folder}|${figure.slug}`
    const known = jobs.get(key)
    const requestId = extra.requestId ?? known?.requestId
    jobs.set(key, {
      key,
      project,
      figure,
      priority: Math.max(known?.priority ?? 0, extra.priority ?? 0),
      notBefore: extra.notBefore ?? now(),
      attempts: extra.attempts ?? known?.attempts ?? 0,
      ...(requestId === undefined ? {} : { requestId })
    })
  }

  async function refreshRoots(at: number): Promise<void> {
    if (at - rootsAt < PROJECTS_EVERY_MS) {
      return
    }
    rootsAt = at
    const roots = new Set(deps.projectRoots())
    for (const root of watched.keys()) {
      if (!roots.has(root)) {
        watched.delete(root)
      }
    }
    for (const root of roots) {
      const entry = watched.get(root)
      if (!entry || at - entry.checkedAt >= PROJECTS_EVERY_MS) {
        const project = await findHostFigureProject(root)
        watched.set(root, {
          project,
          checkedAt: at,
          scenes: entry?.project ? entry.scenes : new Map(),
          scenesAt: entry?.scenesAt ?? 0,
          hotUntil: entry?.hotUntil ?? 0,
          stampAt: entry?.stampAt ?? 0
        })
      }
    }
  }

  async function lookAt(entry: Watched, at: number): Promise<void> {
    const project = entry.project
    if (!project) {
      return
    }
    const fresh = await desktopFresh(project)
    const every = entry.hotUntil > at ? SCENES_HOT_MS : SCENES_COLD_MS
    if (at - entry.scenesAt >= every) {
      entry.scenesAt = at
      const scenes = await listHostFigureScenes(project)
      const seen = new Set<string>()
      for (const scene of scenes) {
        seen.add(scene.path)
        const known = entry.scenes.get(scene.path)
        if (known === scene.signature) {
          continue
        }
        entry.scenes.set(scene.path, scene.signature)
        if (known !== undefined) {
          entry.hotUntil = at + HOT_FOR_MS
        }
        // Why not while the desktop is fresh: it renders every change itself, at full fidelity.
        if (!fresh) {
          enqueue(
            project,
            { folder: scene.folder, slug: scene.slug },
            { priority: known === undefined ? 0 : 1 }
          )
        }
      }
      for (const path of entry.scenes.keys()) {
        if (!seen.has(path)) {
          entry.scenes.delete(path)
        }
      }
    }
    // Why after the scenes: a request may name a figure this look found only now.
    for (const request of await listHostFigureRequests(project)) {
      const figure = project.folders
        .map((folder) => ({ folder, slug: request.slug }))
        .find((candidate) => entry.scenes.has(`${candidate.folder}/${candidate.slug}.excalidraw`))
      if (!figure) {
        // Why kept: a scene not looked over yet; the next look (soon, since it is hot) finds it.
        if (at - request.requestedAt < HOT_FOR_MS) {
          entry.hotUntil = at + HOT_FOR_MS
        }
        continue
      }
      if (!hostTakesRequest({ desktopFresh: fresh, requestedAt: request.requestedAt, now: at })) {
        continue
      }
      if (await claimHostFigureRequest(request)) {
        enqueue(project, figure, { priority: 2, ...(request.id ? { requestId: request.id } : {}) })
        entry.hotUntil = at + HOT_FOR_MS
      }
    }
    if (entry.scenes.size && at - entry.stampAt >= HOST_STAMP_EVERY_MS) {
      entry.stampAt = at
      await writeHostRendererStamp(project, at, HOST_STAMP_EVERY_MS)
    }
  }

  async function run(job: Job): Promise<void> {
    const scenePath = join(job.project.root, job.figure.folder, `${job.figure.slug}.excalidraw`)
    const disk = await readFile(scenePath, 'utf8').catch(() => null)
    if (disk === null) {
      return
    }
    const text = await keepHostPersonEdits(job.project, job.figure, disk)
    const hash = sceneSha256(text)
    const sidecar = await readHostSidecar(job.project, job.figure.slug)
    if (sidecar?.sceneSha256 === hash && !sidecar.failure) {
      return
    }
    if (!job.requestId && (knownHostFailure(sidecar, hash) || (await desktopFresh(job.project)))) {
      return
    }
    try {
      const rendered = await deps.renderer.render(text)
      await writeHostPreview(job.project, job.figure, hash, rendered)
    } catch (error) {
      const info = describeFigureHostError(error)
      if (info.retryable && !job.requestId && job.attempts < 1) {
        enqueue(job.project, job.figure, {
          priority: job.priority,
          notBefore: now() + RETRY_MS,
          attempts: job.attempts + 1
        })
        return
      }
      await writeHostFailure(job.project, job.figure, {
        sceneSha256: hash,
        message: info.message,
        kind: info.kind,
        retryable: info.retryable,
        ...(job.requestId ? { requestId: job.requestId } : {})
      })
    }
  }

  /** The next due job: requests before changes before first looks, oldest first among equals. */
  function nextJob(at: number): Job | null {
    let best: Job | null = null
    for (const job of jobs.values()) {
      if (job.notBefore > at) {
        continue
      }
      if (
        !best ||
        job.priority > best.priority ||
        (job.priority === best.priority && job.notBefore < best.notBefore)
      ) {
        best = job
      }
    }
    return best
  }

  function pump(): void {
    if (rendering || stopped) {
      return
    }
    const job = nextJob(now())
    if (!job) {
      return
    }
    jobs.delete(job.key)
    rendering = run(job)
      .catch((error: unknown) =>
        deps.log?.(`[figure-host] ${job.figure.slug}: ${describeFigureHostError(error).message}`)
      )
      .finally(() => {
        rendering = null
        pump()
      })
  }

  return {
    /** One look over the projects that are due, then the next render if none is running. */
    tick: async (): Promise<void> => {
      if (looking || stopped) {
        return
      }
      looking = true
      try {
        const at = now()
        await refreshRoots(at)
        for (const entry of watched.values()) {
          await lookAt(entry, at).catch((error: unknown) =>
            deps.log?.(
              `[figure-host] ${entry.project?.root ?? ''}: ${describeFigureHostError(error).message}`
            )
          )
        }
      } finally {
        looking = false
      }
      pump()
    },
    /** Resolves once the render in progress (if any) has finished; for tests. */
    idle: async (): Promise<void> => {
      while (rendering) {
        await rendering
      }
    },
    stop: async (): Promise<void> => {
      stopped = true
      jobs.clear()
      await deps.renderer.close()
    }
  }
}

export type FigureHostService = ReturnType<typeof createFigureHostService>
