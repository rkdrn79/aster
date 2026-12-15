import type { ResearchRunEndState } from '../../../shared/research/research-inbox'
import type { ResearchRunExecutionState } from '../../../shared/research/research-run-manifest'
import { publishResearchRunEnd } from './research-run-end-events'

// The manifest source of Run-end events: a Run run.json shows `running` and later an end. The
// SLURM tracker and the remote result passes publish their own ends when they write run.json, so
// this poll covers the rest (a Run an agent started with `run exec` on this host) and backs the
// others up. The first read of a project only seeds what it sees; a Run is announced only when
// this process saw it running, so a restart never re-announces what already ended.

const POLL_MS = 60_000

/** One Run as a workspace's `.aster/` overview lists it. */
export type PolledRun = {
  experiment: string
  run: string
  state: ResearchRunExecutionState
  finishedAt: string | null
}

export type ResearchRunEndPollOptions = {
  /** Workspaces to look at; a workspace that cannot be read is skipped for this pass. */
  listWorktreeIds: () => readonly string[]
  /** The workspace's project folder and Runs, or null when it is not a research project. */
  readRuns: (worktreeId: string) => Promise<{ project: string; runs: readonly PolledRun[] } | null>
  now?: () => Date
}

function isEndState(state: ResearchRunExecutionState): state is ResearchRunEndState {
  return state === 'succeeded' || state === 'failed' || state === 'cancelled'
}

const END_REASON: Record<ResearchRunEndState, string> = {
  succeeded: 'The Run finished.',
  failed: 'The Run failed.',
  cancelled: 'The Run was cancelled.'
}

export function createResearchRunEndPoll(options: ResearchRunEndPollOptions): {
  /** One pass over every workspace; passes never overlap. */
  poll: () => Promise<void>
  start: () => void
  stop: () => void
} {
  const now = options.now ?? (() => new Date())
  /** Per workspace: each Run's last seen state, merged so a Run that leaves the overview's
   *  window is not forgotten. */
  const seen = new Map<string, Map<string, ResearchRunExecutionState>>()
  let timer: ReturnType<typeof setInterval> | null = null
  let polling = false

  async function pollWorktree(worktreeId: string): Promise<void> {
    let read: Awaited<ReturnType<ResearchRunEndPollOptions['readRuns']>>
    try {
      read = await options.readRuns(worktreeId)
    } catch {
      return
    }
    if (!read) {
      return
    }
    const previous = seen.get(worktreeId)
    if (previous) {
      for (const run of read.runs) {
        const key = `${run.experiment}/${run.run}`
        if (previous.get(key) === 'running' && isEndState(run.state)) {
          await publishResearchRunEnd({
            project: read.project,
            worktreeId,
            experiment: run.experiment,
            run: key,
            state: run.state,
            jobState: null,
            reason: END_REASON[run.state],
            source: 'manifest',
            endedAt: run.finishedAt ?? now().toISOString()
          })
        }
      }
    }
    seen.set(
      worktreeId,
      new Map([
        ...(previous ?? []),
        ...read.runs.map((run) => [`${run.experiment}/${run.run}`, run.state] as const)
      ])
    )
  }

  async function poll(): Promise<void> {
    if (polling) {
      return
    }
    polling = true
    try {
      const ids = new Set(options.listWorktreeIds())
      for (const id of seen.keys()) {
        if (!ids.has(id)) {
          seen.delete(id)
        }
      }
      for (const id of ids) {
        await pollWorktree(id)
      }
    } finally {
      polling = false
    }
  }

  return {
    poll,
    start: () => {
      timer ??= setInterval(() => void poll().catch(() => undefined), POLL_MS)
      timer.unref?.()
    },
    stop: () => {
      if (timer) {
        clearInterval(timer)
        timer = null
      }
    }
  }
}
