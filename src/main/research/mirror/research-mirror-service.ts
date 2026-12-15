import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-environment'
import { LOCAL_EXECUTION_HOST_ID } from '../../../shared/execution-host'
import {
  RESEARCH_MIRROR_REQUEST_SCHEMA,
  type ResearchMirrorRequest
} from '../../../shared/research/research-mirror'
import { findResearchHostEntry } from '../../../shared/research/research-remote-hosts'
import {
  remoteProjectFolderName,
  type ResearchRemoteRunRequest
} from '../../../shared/research/research-remote-run'
import { sampleResearchComputeHost } from '../research-compute-sample'
import { createLocalHostOps } from '../remote-run/research-host-ops'
import { homeRecordRoot, readHomeHostsFile } from '../remote-run/research-remote-run-home'
import {
  addResearchRemoteActiveRun,
  readResearchRemoteActiveRuns,
  removeResearchRemoteActiveRun,
  researchRemoteRunKey,
  updateResearchRemoteActiveRun
} from '../remote-run/research-remote-run-store'
import type { ResearchMirrorAdminDeps } from './research-mirror-admin'
import type { ResearchMirrorHomeDeps } from './research-mirror-home'
import { researchMirrorPeerAccess } from './research-mirror-peer-access'
import {
  closeResearchMirrorPeers,
  relayMirrorPeer,
  type HomeMirror
} from './research-mirror-peer-client'
import { researchMirrorStore } from './research-mirror-store'
import {
  createResearchMirrorProcesses,
  createResearchMirrorTargetRuns
} from './research-mirror-supervisor'
import { endRevokedMirrorRun, isMirrorRun, syncMirrorRun } from './research-mirror-sync'
import type { ResearchMirrorTargetDeps } from './research-mirror-target'
import { publishResearchRunEnd } from '../workers/research-run-end-events'

/** The real world for both ends of a mirror, on the runtime this process is. */

const THIS_SERVER = 'this server'
const SYNC_INTERVAL_MS = 30_000

/** The harness this runtime ships: beside orcad in its slot, or in the source tree in dev. */
export function resolveMirrorHarness(): { cli: string; node: string } | null {
  if (process.versions.electron) {
    return null
  }
  const candidates = [
    join(__dirname, 'research-harness', 'cli.mjs'),
    join(dirname(process.argv[1] ?? __dirname), 'research-harness', 'cli.mjs'),
    join(getAppEnvironment().getAppPath(), 'src', 'research-harness', 'cli.mjs')
  ]
  const cli = candidates.find((candidate) => existsSync(candidate))
  return cli ? { cli, node: process.execPath } : null
}

export function researchMirrorAdminDeps(): ResearchMirrorAdminDeps {
  return {
    store: researchMirrorStore(),
    access: researchMirrorPeerAccess(),
    now: () => new Date(),
    onHomeRevoked: async (mirrorId) => {
      closeResearchMirrorPeers(mirrorId)
      await endRevokedRuns(mirrorId)
    }
  }
}

let targetRuns: ReturnType<typeof createResearchMirrorTargetRuns> | null = null

export function researchMirrorTargetDeps(): ResearchMirrorTargetDeps {
  targetRuns ??= createResearchMirrorTargetRuns()
  return {
    now: () => new Date(),
    store: researchMirrorStore(),
    runs: targetRuns,
    processes: createResearchMirrorProcesses(),
    ops: createLocalHostOps(THIS_SERVER),
    sample: () =>
      sampleResearchComputeHost({ targetId: LOCAL_EXECUTION_HOST_ID, workspacePaths: [] }),
    harness: resolveMirrorHarness
  }
}

function peerFor(mirror: HomeMirror) {
  return relayMirrorPeer(mirror, researchMirrorPeerAccess()?.relayUrl() ?? null)
}

export function researchMirrorHomeDeps(): ResearchMirrorHomeDeps {
  return {
    now: () => new Date(),
    home: createLocalHostOps(THIS_SERVER),
    store: researchMirrorStore(),
    relayUrl: () => researchMirrorPeerAccess()?.relayUrl() ?? null,
    peer: peerFor,
    sampleHome: () =>
      sampleResearchComputeHost({ targetId: LOCAL_EXECUTION_HOST_ID, workspacePaths: [] }),
    register: addResearchRemoteActiveRun
  }
}

/**
 * The card that asks the person to register a mirror, when this server's relay is on: what the
 * agent asked for, and hosts.json's entry for that server as a starting point for the form.
 */
export async function mirrorRegistrationSuggestion(
  request: Pick<ResearchRemoteRunRequest, 'project' | 'server'>,
  need: ResearchMirrorRequest['need']
): Promise<ResearchMirrorRequest | null> {
  if (!researchMirrorPeerAccess()?.relayUrl()) {
    return null
  }
  const ops = createLocalHostOps(THIS_SERVER)
  const hosts = await readHomeHostsFile(
    ops,
    request.project,
    await homeRecordRoot(ops, request.project)
  ).catch(() => null)
  const hint = hosts?.ok ? findResearchHostEntry(hosts.document, [request.server]) : null
  return {
    schema: RESEARCH_MIRROR_REQUEST_SCHEMA,
    digest: createHash('sha256')
      .update(`${request.server.toLowerCase()}\0${request.project}`)
      .digest('hex')
      .slice(0, 32),
    server: request.server,
    home: null,
    project: { name: remoteProjectFolderName(request.project), homePath: request.project },
    base: hint?.entry.base ?? null,
    datasets: hint?.entry.datasets ?? {},
    env: hint?.entry.env ?? {},
    need
  }
}

async function endRevokedRuns(mirrorId: string): Promise<void> {
  const home = createLocalHostOps(THIS_SERVER)
  for (const run of await readResearchRemoteActiveRuns()) {
    if (run.mirrorId === mirrorId) {
      await endRevokedMirrorRun({ now: () => new Date(), home }, run, null).catch(() => undefined)
      await removeResearchRemoteActiveRun(researchRemoteRunKey(run))
    }
  }
}

let syncing = false

/** One pass over every Run this server sent through a mirror. Passes never overlap. */
export async function syncResearchMirrorRuns(): Promise<void> {
  if (syncing) {
    return
  }
  syncing = true
  try {
    const mirrors = await researchMirrorStore().list()
    const home = createLocalHostOps(THIS_SERVER)
    for (const run of await readResearchRemoteActiveRuns()) {
      if (!isMirrorRun(run)) {
        continue
      }
      const key = researchRemoteRunKey(run)
      const mirror = mirrors.find(
        (item): item is HomeMirror => item.id === run.mirrorId && item.role === 'home'
      )
      try {
        if (!mirror) {
          await endRevokedMirrorRun({ now: () => new Date(), home }, run, null)
          await removeResearchRemoteActiveRun(key)
          await publishResearchRunEnd({
            project: run.project,
            experiment: run.experiment,
            run: `${run.experiment}/${run.runId}`,
            state: 'failed',
            jobState: null,
            reason: 'The mirror was revoked, so its results stop coming back here.',
            source: 'mirror',
            endedAt: new Date().toISOString()
          }).catch(() => undefined)
          continue
        }
        const result = await syncMirrorRun(
          { now: () => new Date(), home, peer: peerFor(mirror) },
          run
        )
        await (result.ended
          ? removeResearchRemoteActiveRun(key)
          : updateResearchRemoteActiveRun(key, () => result.run))
        // The home orcad followed this Run through the relay with the Mac off: say it ended.
        if (result.end) {
          await publishResearchRunEnd({
            project: run.project,
            experiment: run.experiment,
            run: `${run.experiment}/${run.runId}`,
            ...result.end,
            source: 'mirror'
          }).catch(() => undefined)
        }
      } catch (error) {
        // Why keep it: the relay or the target may be away for a while; the Run is not lost.
        const message = error instanceof Error ? error.message : String(error)
        await updateResearchRemoteActiveRun(key, (current) => ({
          ...current,
          lastError: message.slice(0, 1000)
        })).catch(() => undefined)
      }
    }
  } finally {
    syncing = false
  }
}

/** Starts the interval on a server runtime, and one pass now for Runs from before a restart. */
export function startResearchMirrorRuns(): () => void {
  const timer = setInterval(() => {
    void syncResearchMirrorRuns()
  }, SYNC_INTERVAL_MS)
  timer.unref?.()
  void syncResearchMirrorRuns()
  return () => {
    clearInterval(timer)
    closeResearchMirrorPeers()
  }
}
