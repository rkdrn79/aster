import { Buffer } from 'node:buffer'
import {
  REMOTE_BUNDLE_FILE,
  REMOTE_PATCH_FILE
} from '../../../shared/research/research-remote-launch'
import {
  REMOTE_RUN_MAX_BUNDLE_BYTES,
  type ResearchRemoteRunLaunch,
  type ResearchRemoteRunPlan
} from '../../../shared/research/research-remote-run'
import {
  RESEARCH_MIRROR_CHUNK_BYTES,
  type ResearchMirrorLaunched
} from '../../../shared/research/research-mirror'
import {
  recordOf,
  updateHomeRunManifest,
  type homeRunFiles
} from '../remote-run/research-remote-run-home'
import {
  markHomeRunFailed,
  removeHomeStage,
  writeRemotePhase
} from '../remote-run/research-remote-run-ship'
import type { ResearchRemoteActiveRun } from '../remote-run/research-remote-run-store'
import type { ResearchMirrorHomeDeps } from './research-mirror-home'
import type { HomeMirror, ResearchMirrorPeer } from './research-mirror-peer-client'

/** Carrying a Run's code to the target through the relay, and starting it there. */

const LAUNCH_TIMEOUT_MS = 5 * 60_000

async function upload(
  deps: ResearchMirrorHomeDeps,
  peer: ResearchMirrorPeer,
  input: { mirror: HomeMirror; runId: string; from: string; file: 'bundle' | 'patch' }
): Promise<void> {
  const size = await deps.home.size(input.from)
  if (size === null) {
    throw new Error(`${input.from} is not on this server.`)
  }
  if (size > REMOTE_RUN_MAX_BUNDLE_BYTES) {
    throw new Error(
      `The code is ${Math.round(size / 1024 / 1024)} MiB, more than the ${Math.round(REMOTE_RUN_MAX_BUNDLE_BYTES / 1024 / 1024)} MiB a mirror takes.`
    )
  }
  let offset = 0
  do {
    const chunk =
      size === 0
        ? Buffer.alloc(0)
        : await deps.home.readChunk(input.from, offset, RESEARCH_MIRROR_CHUNK_BYTES)
    if (!chunk || (chunk.length === 0 && size > 0)) {
      throw new Error(`${input.from} ended early.`)
    }
    await peer.call('researchMirror.peer.upload', {
      mirrorId: input.mirror.id,
      runId: input.runId,
      file: input.file,
      offset,
      data: chunk.toString('base64')
    })
    offset += chunk.length
  } while (offset < size)
}

export async function carryOutMirrorLaunch(
  deps: ResearchMirrorHomeDeps,
  mirror: HomeMirror,
  launch: ResearchRemoteRunLaunch,
  input: {
    plan: ResearchRemoteRunPlan
    files: ReturnType<typeof homeRunFiles>
    root: ResearchRemoteActiveRun['recordRoot']
  }
): Promise<void> {
  const { plan, files } = input
  const shared = {
    now: deps.now,
    home: { ops: deps.home, targetId: null, label: mirror.home.label }
  }
  const peer = deps.peer(mirror)
  const startedAt = deps.now().toISOString()
  try {
    await writeRemotePhase(shared, files.manifest, 'shipping', {
      server: plan.server,
      route: 'relay',
      mirror: mirror.id,
      targetId: null,
      base: plan.base,
      runDirectory: plan.runDirectory,
      projectRoot: plan.projectRoot,
      launcher: plan.launcher,
      commit: launch.commit,
      dirty: launch.dirty,
      gpus: launch.gpus,
      timeLimit: launch.timeLimit,
      proposal: launch.proposal,
      syncedAt: startedAt
    })
    await upload(deps, peer, {
      mirror,
      runId: launch.runId,
      from: `${launch.stageDirectory}/${REMOTE_BUNDLE_FILE}`,
      file: 'bundle'
    })
    if (launch.dirty) {
      await upload(deps, peer, {
        mirror,
        runId: launch.runId,
        from: `${launch.stageDirectory}/${REMOTE_PATCH_FILE}`,
        file: 'patch'
      })
    }
    const launched = await peer.call<ResearchMirrorLaunched>(
      'researchMirror.peer.launch',
      {
        mirrorId: mirror.id,
        spec: {
          runId: launch.runId,
          experiment: launch.experiment,
          name: launch.name,
          argv: launch.argv,
          cwd: launch.cwd,
          projectSubdir: launch.projectSubdir,
          execArgs: launch.execArgs,
          gpus: launch.gpus,
          timeLimit: launch.timeLimit,
          ...(launch.partition ? { partition: launch.partition } : {}),
          ...(launch.cpus ? { cpus: launch.cpus } : {}),
          ...(launch.memory ? { memory: launch.memory } : {}),
          data: launch.data,
          commit: launch.commit,
          dirty: launch.dirty
        }
      },
      LAUNCH_TIMEOUT_MS
    )
    const now = deps.now().toISOString()
    await updateHomeRunManifest(deps.home, files.manifest, (manifest) => ({
      ...manifest,
      execution: {
        state: 'running',
        reportedBy: 'manifest',
        observedAt: now,
        exitCode: null,
        source: 'aster-remote',
        evidence: 'reported'
      },
      remote: {
        ...recordOf(manifest.remote),
        phase: launched.launcher === 'slurm' ? 'queued' : 'running',
        launcher: launched.launcher,
        runDirectory: launched.runDirectory,
        projectRoot: launched.projectRoot,
        jobId: launched.jobId,
        pid: launched.pid,
        syncedAt: now,
        error: null
      }
    }))
    await deps.register({
      homeTargetId: null,
      project: launch.project,
      recordRoot: input.root,
      experiment: launch.experiment,
      runId: launch.runId,
      server: plan.server,
      targetId: mirror.id,
      runDirectory: launched.runDirectory,
      projectRoot: launched.projectRoot,
      launcher: launched.launcher,
      jobId: launched.jobId,
      pid: launched.pid,
      metricsOffset: 0,
      logOffset: 0,
      startedAt,
      goneCount: 0,
      settleCount: 0,
      lastError: null,
      mirrorId: mirror.id
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await markHomeRunFailed(shared, files.manifest, message).catch(() => undefined)
    throw error
  } finally {
    await removeHomeStage(shared, launch.stageDirectory)
  }
}
