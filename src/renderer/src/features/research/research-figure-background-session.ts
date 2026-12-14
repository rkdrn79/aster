import {
  createFigureBackgroundRunner,
  type FigureRunnerDeps
} from './research-figure-background-run'
import {
  createFigureBackgroundWatch,
  type FigureCriticRequest
} from './research-figure-background-watch'
import { createFigureRenderQueue } from './research-figure-render-queue'
import type { FigureTarget } from './research-figures-export'
import { projectOwnerKey, type ProjectFileOwner } from './research-project-files'

const OWNERS_EVERY_TICKS = 10
/**
 * Renders at once. Two, so a harness request is not held up behind a big scene on a slow link;
 * each render holds one scene and its exports, and the PDF printer takes them one at a time.
 */
export const RENDER_CONCURRENCY = 2
/** A render past this is given up on; a big scene over a slow link needs minutes, not more. */
export const RENDER_TIMEOUT_MS = 4 * 60_000

export type FigureSessionDeps = {
  /** Every research project to look after (this computer or a connected host). */
  owners: () => readonly ProjectFileOwner[]
  runner: FigureRunnerDeps
  /** Starts the art director an agent asked for. */
  startCritic: (request: FigureCriticRequest) => void
}

const jobKey = (target: FigureTarget): string =>
  `${projectOwnerKey(target.owner)}|${target.folder}|${target.slug}`

/**
 * One window's turn as the app's figure renderer: watches the projects, renders what lags, answers
 * `figures preview` requests and starts art directors, one tick at a time. Only the window the main
 * process elects leader has a session; `stop` ends it when another window takes over, abandoning
 * what is running and leaving unanswered requests in the project for the new leader.
 */
export function createFigureBackgroundSession(deps: FigureSessionDeps) {
  let stopped = false
  const runner = createFigureBackgroundRunner(deps.runner)
  const queue = createFigureRenderQueue<FigureTarget>({
    concurrency: RENDER_CONCURRENCY,
    timeoutMs: RENDER_TIMEOUT_MS,
    run: runner.run,
    onFailure: runner.fail
  })
  const watch = createFigureBackgroundWatch({
    render: (request) => {
      if (stopped) {
        return
      }
      const key = jobKey(request.target)
      if (request.requestId) {
        runner.noteRequest(key, request.requestId)
      }
      queue.schedule(key, request.target, {
        priority: request.priority,
        ...(request.delayMs === undefined ? {} : { delayMs: request.delayMs })
      })
    },
    critic: (request) => {
      if (!stopped) {
        deps.startCritic(request)
      }
    }
  })
  let ticks = 0
  return {
    tick: (): void => {
      if (stopped) {
        return
      }
      if (ticks % OWNERS_EVERY_TICKS === 0) {
        watch.setProjects(deps.owners())
      }
      ticks += 1
      watch.tick()
      queue.pump()
    },
    stop: (): void => {
      stopped = true
      watch.stop()
      queue.stop()
    },
    isStopped: (): boolean => stopped
  }
}

export type FigureBackgroundSession = ReturnType<typeof createFigureBackgroundSession>

/** The part of the preload API a renderer needs to offer itself as the app's figure renderer. */
export type FigureTickApi = {
  onBackgroundTick: (
    listener: () => void,
    options: { kind: 'app' | 'window' | 'side'; onLeader: (leads: boolean) => void }
  ) => () => void
}

/**
 * Offers this window to the main process as the figure renderer. A session runs only while the
 * main process says this window leads (ticks arrive only then too), and is stopped the moment
 * another window takes over, so two windows never render or start art directors at once.
 * Returns what unbinds it (the window closing, or the page unmounting).
 */
export function bindFigureRendererToLeader(
  api: FigureTickApi,
  kind: 'app' | 'window' | 'side',
  makeSession: () => FigureBackgroundSession
): () => void {
  let session: FigureBackgroundSession | null = null
  const off = api.onBackgroundTick(() => session?.tick(), {
    kind,
    onLeader: (leads) => {
      if (leads && !session) {
        session = makeSession()
      } else if (!leads) {
        session?.stop()
        session = null
      }
    }
  })
  return () => {
    session?.stop()
    session = null
    off()
  }
}
