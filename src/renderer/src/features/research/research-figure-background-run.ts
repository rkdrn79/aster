import type { FigureRenderJob, FigureRenderOutcome } from './research-figure-render-queue'
import type {
  BackgroundRenderProgress,
  BackgroundRenderResult
} from './research-figure-background-render'
import { describeRenderError } from './research-figure-preview-check'
import type { FigureRenderFailure } from './research-figure-preview-check'
import type { FigureTarget } from './research-figures-export'

/** How long an open editor gets to export an agent's write before the background does it. */
export const EDITOR_GRACE_MS = 8000
/** Waits before the first and second retry of a render that failed for a reason that may pass. */
export const RETRY_DELAYS_MS = [15_000, 45_000]
/** A render that ran out of time is tried once more, not twice: it holds a slot for minutes. */
const TIMEOUT_RETRIES = 1

export type FigureRunnerDeps = {
  render: (
    target: FigureTarget,
    options: {
      editorGraceOver: boolean
      requestId?: string
      signal: AbortSignal
      progress: BackgroundRenderProgress
    }
  ) => Promise<BackgroundRenderResult>
  /**
   * Says in the project why a version could not be drawn (`sceneSha256` null: the version the file
   * has now); never throws a failure of its own.
   */
  report: (
    target: FigureTarget,
    failure: Omit<FigureRenderFailure, 'at' | 'sceneSha256'> & { sceneSha256: string | null }
  ) => Promise<void>
}

/**
 * The background renderer's policy around one render: which `figures preview` request it answers,
 * what a failure means (retry what may pass, say in the sidecar what will not), and that a render
 * that ended well leaves no failure behind. The queue calls `run`, and `fail` when `run` throws or
 * times out.
 */
export function createFigureBackgroundRunner(deps: FigureRunnerDeps) {
  /** The latest `figures preview` request per figure that no render has answered yet. */
  const requests = new Map<string, string>()
  const progresses = new Map<string, BackgroundRenderProgress>()
  const failures = new Map<string, number>()

  const finished = (key: string): void => {
    requests.delete(key)
    progresses.delete(key)
    failures.delete(key)
  }

  return {
    /** A `figures preview` call is waiting on this figure. */
    noteRequest: (key: string, requestId: string): void => {
      requests.set(key, requestId)
    },
    run: async (
      job: FigureRenderJob<FigureTarget>,
      signal: AbortSignal
    ): Promise<FigureRenderOutcome> => {
      const progress: BackgroundRenderProgress = {}
      progresses.set(job.key, progress)
      const requestId = requests.get(job.key)
      const result = await deps.render(job.value, {
        editorGraceOver: job.attempt > 0,
        ...(requestId === undefined ? {} : { requestId }),
        signal,
        progress
      })
      if (result === 'deferred') {
        return { retryInMs: EDITOR_GRACE_MS }
      }
      finished(job.key)
      return 'done'
    },
    fail: async (
      job: FigureRenderJob<FigureTarget>,
      error: unknown
    ): Promise<FigureRenderOutcome> => {
      const info = describeRenderError(error)
      const requestId = requests.get(job.key)
      const sceneSha256 = progresses.get(job.key)?.sceneSha256 ?? null
      const count = (failures.get(job.key) ?? 0) + 1
      failures.set(job.key, count)
      const delays =
        info.kind === 'timeout' ? RETRY_DELAYS_MS.slice(0, TIMEOUT_RETRIES) : RETRY_DELAYS_MS
      const retryIn = info.retryable ? delays[count - 1] : undefined
      // Why the interim note only with a request: that call is waiting and should hear at once;
      // a change nobody waits on is retried quietly and reported when the retries are used up.
      if (retryIn === undefined || requestId !== undefined) {
        await deps.report(job.value, {
          sceneSha256,
          message: info.message,
          kind: info.kind,
          retryable: info.retryable,
          ...(requestId === undefined ? {} : { requestId })
        })
      }
      if (retryIn === undefined) {
        finished(job.key)
        return 'done'
      }
      return { retryInMs: retryIn }
    }
  }
}

export type FigureBackgroundRunner = ReturnType<typeof createFigureBackgroundRunner>
