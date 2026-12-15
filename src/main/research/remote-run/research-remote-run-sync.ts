import { buildArtifactListCommand } from '../../../shared/research/research-remote-launch'
import { remoteArtifactRef } from '../../../shared/research/research-remote-run'
import {
  isTerminalResearchJobState,
  type ResearchSlurmJobObservation
} from '../../../shared/research/research-slurm-accounting'
import type { ResearchRunJobState } from '../../../shared/research/research-run-manifest'
import { RESEARCH_RECORD_ROOTS } from '../../../shared/research/research-run-reference'
import type { ResearchHostOps } from './research-host-ops'
import {
  copyLog,
  copyMetrics,
  launcherIsAlive,
  launchLogTail,
  METRICS_PASSES,
  observeJob
} from './research-remote-run-copy'
import { homeRunFiles, recordOf, updateHomeRunManifest } from './research-remote-run-home'
import type { ResearchRemoteActiveRun } from './research-remote-run-store'

const ARTIFACT_LIMIT = 200
const GONE_PASSES = 2
/** Passes to wait for a finished harness to write its digest and summary before giving up on them. */
const SETTLE_PASSES = 4

export type ResearchRemoteSyncDeps = {
  now(): Date
  /** The host a home project lives on. */
  homeOps(homeTargetId: string | null): ResearchHostOps
  opsFor(targetId: string, label: string): ResearchHostOps
  /** Where a Run is read from when it is not a shell on the server (a mirror through the relay). */
  source?(run: ResearchRemoteActiveRun): Promise<ResearchRemoteRunSource>
}

/** What a pass reads about a Run on another server, whichever way the server is reached. */
export type ResearchRemoteRunSource = {
  /** The Run's files on the server, by their paths there. */
  files: Pick<ResearchHostOps, 'readText' | 'size' | 'readChunk'>
  observe(
    run: ResearchRemoteActiveRun
  ): Promise<{ observed: ResearchSlurmJobObservation | null; alive: boolean | null }>
  launchLogTail(run: ResearchRemoteActiveRun): Promise<string>
  /** Absolute paths of the Run's artifacts there, or null when they could not be listed. */
  artifacts(artifactsDirectory: string): Promise<string[] | null>
}

/** The desktop's way: a shell on the server over SSH. */
export function shellRemoteRunSource(remote: ResearchHostOps): ResearchRemoteRunSource {
  return {
    files: remote,
    observe: async (run) => {
      const observed = run.jobId ? await observeJob(remote, run.jobId) : null
      return { observed, alive: await launcherIsAlive(remote, run, observed) }
    },
    launchLogTail: (run) => launchLogTail(remote, run),
    artifacts: async (directory) => {
      const listed = await remote.exec(buildArtifactListCommand(directory, ARTIFACT_LIMIT), 30_000)
      return listed.ok
        ? listed.stdout
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
        : null
    }
  }
}

/** How a Run that came home ended, for the host's Run-end event. */
export type ResearchRemoteRunEnd = {
  state: 'succeeded' | 'failed' | 'cancelled'
  jobState: ResearchRunJobState | null
  /** One short line, never the remote's own text. */
  reason: string | null
  endedAt: string
}

export type ResearchRemoteSyncResult = {
  run: ResearchRemoteActiveRun
  /** True once the Run has ended and its last results are in the home Run. */
  ended: boolean
  /** Set with `ended`: how it ended. */
  end?: ResearchRemoteRunEnd
}

type Json = Record<string, unknown>

/**
 * The remote record's own evidence, carried over as it is: `process-exit` only when the harness
 * there saw the process end itself, never for an exit an agent reported with `run finish`.
 */
function remoteEvidence(evidence: unknown): string {
  return typeof evidence === 'string' && evidence.trim() ? evidence.slice(0, 64) : 'reported'
}

function terminal(state: unknown): state is 'succeeded' | 'failed' | 'cancelled' {
  return state === 'succeeded' || state === 'failed' || state === 'cancelled'
}

/**
 * One pass over a Run on another server: new metrics and log lines go into the home Run, its
 * state follows the remote Run's own run.json (or the SLURM job, or the process, before there is
 * one), and when it has ended the digest and summary come back and the big files are recorded as
 * `path@server`. The home run.json is written last, so a watch fires only after everything else
 * is in place.
 */
export async function syncRemoteRun(
  deps: ResearchRemoteSyncDeps,
  run: ResearchRemoteActiveRun
): Promise<ResearchRemoteSyncResult> {
  const source = deps.source
    ? await deps.source(run)
    : shellRemoteRunSource(deps.opsFor(run.targetId, run.server))
  const remote = source.files
  const home = deps.homeOps(run.homeTargetId)
  const homeFiles = homeRunFiles({
    project: run.project,
    root: run.recordRoot,
    experiment: run.experiment,
    runId: run.runId
  })
  const remoteFiles = homeRunFiles({
    project: run.projectRoot,
    // Why the first: the harness on the server starts the project's records in the newest layout.
    root: RESEARCH_RECORD_ROOTS[0],
    experiment: run.experiment,
    runId: run.runId
  })
  const now = deps.now().toISOString()

  const manifestText = await remote.readText(remoteFiles.manifest, 1024 * 1024)
  let remoteManifest: Json | null = null
  if (manifestText !== null) {
    try {
      remoteManifest = recordOf(JSON.parse(manifestText))
    } catch {
      remoteManifest = null
    }
  }

  const execution = recordOf(remoteManifest?.execution)
  const endedByRun = terminal(execution.state)
  // Why more passes once it ended: nothing will write after this, so what is left is copied now.
  let metricsOffset = run.metricsOffset
  let logOffset = run.logOffset
  if (remoteManifest) {
    metricsOffset = await copyMetrics(
      remote,
      home,
      remoteFiles.metrics,
      homeFiles.metrics,
      metricsOffset
    )
    logOffset = await copyLog(
      remote,
      home,
      remoteFiles.log,
      homeFiles.log,
      logOffset,
      run.server,
      endedByRun ? METRICS_PASSES : 1
    )
  }

  const { observed, alive } = await source.observe(run)
  // The harness writes the exit first, then the digest and summary: wait for them while it is
  // still there, so a watch on the Run fires only when everything is in place.
  if (endedByRun && alive !== false && run.settleCount < SETTLE_PASSES) {
    const ready =
      (await remote.size(remoteFiles.digest)) !== null &&
      (await remote.size(remoteFiles.summary)) !== null
    if (!ready) {
      return {
        run: {
          ...run,
          metricsOffset,
          logOffset,
          settleCount: run.settleCount + 1,
          lastError: null
        },
        ended: false
      }
    }
  }

  const gone = alive === false && !endedByRun ? run.goneCount + 1 : 0
  let failure: string | null = null
  if (!endedByRun && gone >= (remoteManifest ? GONE_PASSES : 1)) {
    const tail = await source.launchLogTail(run)
    failure = remoteManifest
      ? `The process on ${run.server} stopped without recording an exit.${tail ? ` ${tail}` : ''}`
      : `The Run never started on ${run.server}${observed ? ` (job ${observed.rawState.toLowerCase()})` : ''}.${tail ? ` ${tail}` : ''}`
  }
  const ended = endedByRun || failure !== null

  // What the finished Run leaves behind: digest, summary, and where the big files stayed.
  let artifacts: string[] | undefined
  if (ended) {
    for (const [from, to] of [
      [remoteFiles.digest, homeFiles.digest],
      [remoteFiles.summary, homeFiles.summary]
    ] as const) {
      const content = await remote.readText(from, 1024 * 1024)
      if (content !== null) {
        await home.writeText(to, content)
      }
    }
    const listed = await source.artifacts(`${remoteFiles.dir}/artifacts`)
    artifacts = listed ? listed.map((path) => remoteArtifactRef(path, run.server)) : undefined
  }

  const remoteLaunch = recordOf(remoteManifest?.launch)
  // A Run that never recorded an exit ends as the job did when SLURM cancelled it, else failed.
  const finalState = endedByRun
    ? execution.state
    : observed?.state === 'cancelled'
      ? 'cancelled'
      : 'failed'
  const phase = ended
    ? failure && !remoteManifest
      ? ('failed-to-start' as const)
      : ('ended' as const)
    : remoteManifest || observed?.state === 'running' || (run.launcher === 'detached' && alive)
      ? ('running' as const)
      : ('queued' as const)
  const observedState = observed?.state ?? null
  const jobState =
    !ended && observedState && isTerminalResearchJobState(observedState) ? 'running' : observedState
  await updateHomeRunManifest(home, homeFiles.manifest, (manifest) => {
    const remoteBlock = {
      ...recordOf(manifest.remote),
      phase,
      syncedAt: now,
      jobId: run.jobId,
      error: failure,
      ...(artifacts ? { artifacts } : {})
    }
    const next: Json = { ...manifest, remote: remoteBlock }
    if (ended) {
      next.execution = {
        state: finalState,
        reportedBy: 'manifest',
        observedAt: now,
        exitCode: endedByRun && typeof execution.exitCode === 'number' ? execution.exitCode : null,
        source: 'aster-remote',
        evidence: endedByRun ? remoteEvidence(execution.evidence) : 'launcher-gone'
      }
      next.launch = {
        ...recordOf(manifest.launch),
        ...(typeof remoteLaunch.startedAt === 'string'
          ? { startedAt: remoteLaunch.startedAt }
          : {}),
        finishedAt: typeof remoteLaunch.finishedAt === 'string' ? remoteLaunch.finishedAt : now,
        ...(typeof remoteLaunch.durationMs === 'number'
          ? { durationMs: remoteLaunch.durationMs }
          : {}),
        ...(remoteLaunch.signal ? { signal: remoteLaunch.signal } : {})
      }
    } else {
      next.execution = {
        state: 'running',
        reportedBy: 'manifest',
        observedAt: now,
        exitCode: null,
        source: 'aster-remote',
        evidence: 'reported'
      }
      if (typeof remoteLaunch.startedAt === 'string') {
        next.launch = { ...recordOf(manifest.launch), startedAt: remoteLaunch.startedAt }
      }
    }
    if (run.jobId) {
      const remoteJob = recordOf(remoteManifest?.job)
      next.job = {
        ...remoteJob,
        scheduler: 'slurm',
        jobId: run.jobId,
        host: run.server,
        // Why running until the Run is ended here: a job that ended is evidence a watch acts on, and
        // it must not fire before the last metrics, the digest and the summary have come home.
        state: jobState ?? (typeof remoteJob.state === 'string' ? remoteJob.state : 'unknown'),
        observedAt: now,
        reason: ended ? (observed?.reason ?? null) : null,
        exitCode: ended ? (observed?.exitCode ?? null) : null,
        recordedBy: 'aster-remote'
      }
    }
    return next
  })

  return {
    run: { ...run, metricsOffset, logOffset, goneCount: gone, lastError: null },
    ended,
    ...(ended && terminal(finalState)
      ? {
          end: {
            state: finalState,
            jobState: observed?.state ?? null,
            reason: failure
              ? remoteManifest
                ? 'The process on the server stopped without recording an exit.'
                : 'The Run never started on the server.'
              : null,
            endedAt: now
          }
        }
      : {})
  }
}
