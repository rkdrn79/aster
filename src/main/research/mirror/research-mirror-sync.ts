import { Buffer } from 'node:buffer'
import {
  RESEARCH_MIRROR_CHUNK_BYTES,
  type ResearchMirrorRead,
  type ResearchMirrorReadFile,
  type ResearchMirrorRunStatus
} from '../../../shared/research/research-mirror'
import { researchJobStateFromSlurm } from '../../../shared/research/research-slurm-accounting'
import { RESEARCH_RECORD_ROOTS } from '../../../shared/research/research-run-reference'
import type { ResearchHostOps } from '../remote-run/research-host-ops'
import {
  homeRunFiles,
  recordOf,
  updateHomeRunManifest
} from '../remote-run/research-remote-run-home'
import type { ResearchRemoteActiveRun } from '../remote-run/research-remote-run-store'
import {
  syncRemoteRun,
  type ResearchRemoteRunSource,
  type ResearchRemoteSyncResult
} from '../remote-run/research-remote-run-sync'
import type { HomeMirror, ResearchMirrorPeer } from './research-mirror-peer-client'

/**
 * Results back through the relay: the same pass the desktop makes over SSH, reading the Run's
 * files on the target by name. One status call per pass answers the job, the process and the
 * artifacts; the home run.json is still written last, so a watch fires once all else is in.
 */
export async function relayRemoteRunSource(
  peer: ResearchMirrorPeer,
  run: ResearchRemoteActiveRun & { mirrorId: string }
): Promise<ResearchRemoteRunSource> {
  const status = await peer.call<ResearchMirrorRunStatus>('researchMirror.peer.status', {
    mirrorId: run.mirrorId,
    runId: run.runId
  })
  const remote = homeRunFiles({
    project: run.projectRoot,
    root: RESEARCH_RECORD_ROOTS[0],
    experiment: run.experiment,
    runId: run.runId
  })
  const byPath = new Map<string, ResearchMirrorReadFile>([
    [remote.metrics, 'metrics'],
    [remote.log, 'log'],
    [remote.digest, 'digest'],
    [remote.summary, 'summary']
  ])
  const fileOf = (path: string): ResearchMirrorReadFile => {
    const file = byPath.get(path)
    if (!file) {
      throw new Error(`A mirror reads only the Run's own files, not ${path}.`)
    }
    return file
  }
  const read = (file: ResearchMirrorReadFile, offset: number, length: number) =>
    peer.call<ResearchMirrorRead>('researchMirror.peer.read', {
      mirrorId: run.mirrorId,
      runId: run.runId,
      file,
      offset,
      length
    })
  const files: ResearchRemoteRunSource['files'] = {
    size: async (path) => (await read(fileOf(path), 0, 0)).size,
    readChunk: async (path, offset, length) => {
      const answer = await read(fileOf(path), offset, Math.min(length, RESEARCH_MIRROR_CHUNK_BYTES))
      return answer.size === null ? null : Buffer.from(answer.data, 'base64')
    },
    readText: async (path, maxBytes = 512 * 1024) => {
      if (path === remote.manifest) {
        return status.manifest
      }
      const file = fileOf(path)
      const parts: Buffer[] = []
      let offset = 0
      for (;;) {
        const answer = await read(
          file,
          offset,
          Math.min(RESEARCH_MIRROR_CHUNK_BYTES, maxBytes - offset)
        )
        if (answer.size === null) {
          return null
        }
        const chunk = Buffer.from(answer.data, 'base64')
        parts.push(chunk)
        offset += chunk.length
        if (chunk.length === 0 || offset >= answer.size || offset >= maxBytes) {
          return Buffer.concat(parts).toString('utf8')
        }
      }
    }
  }
  return {
    files,
    observe: async () => ({
      observed: status.job
        ? {
            jobId: run.jobId ?? '',
            state: researchJobStateFromSlurm(status.job.rawState),
            rawState: status.job.rawState,
            exitCode: status.job.exitCode,
            signal: null,
            startedAt: null,
            endedAt: null,
            reason: status.job.reason,
            source: 'squeue'
          }
        : null,
      alive: status.alive
    }),
    launchLogTail: async () => status.launchLogTail,
    artifacts: async () => status.artifacts
  }
}

/** One pass for a mirror Run; the home ops are this server's own files. */
export function syncMirrorRun(
  input: { now(): Date; home: ResearchHostOps; peer: ResearchMirrorPeer },
  run: ResearchRemoteActiveRun & { mirrorId: string }
): Promise<ResearchRemoteSyncResult> {
  return syncRemoteRun(
    {
      now: input.now,
      homeOps: () => input.home,
      opsFor: () => {
        throw new Error('A mirror Run is read through the relay.')
      },
      source: () => relayRemoteRunSource(input.peer, run)
    },
    run
  )
}

/**
 * Ends the home Run of a mirror the person revoked: its results stop coming back, and whatever
 * waits on it is told why instead of waiting for ever.
 */
export async function endRevokedMirrorRun(
  input: { now(): Date; home: ResearchHostOps },
  run: ResearchRemoteActiveRun,
  mirrorLabel: string | null
): Promise<void> {
  const now = input.now().toISOString()
  const server = mirrorLabel ?? run.server
  const files = homeRunFiles({
    project: run.project,
    root: run.recordRoot,
    experiment: run.experiment,
    runId: run.runId
  })
  await updateHomeRunManifest(input.home, files.manifest, (manifest) => ({
    ...manifest,
    execution: {
      state: 'failed',
      reportedBy: 'manifest',
      observedAt: now,
      exitCode: null,
      source: 'aster-remote',
      evidence: 'mirror-revoked'
    },
    launch: { ...recordOf(manifest.launch), finishedAt: now },
    remote: {
      ...recordOf(manifest.remote),
      phase: 'ended',
      syncedAt: now,
      error: `The mirror on ${server} was revoked, so its results stop coming back here. The Run may still be running on ${server}.`
    }
  }))
}

export function isMirrorRun(
  run: ResearchRemoteActiveRun
): run is ResearchRemoteActiveRun & { mirrorId: string } {
  return typeof run.mirrorId === 'string'
}

export type { HomeMirror }
