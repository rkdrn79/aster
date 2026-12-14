import { quotePosixShell } from '../../../shared/shell-argument-quoting'
import { remoteHarnessDirectory } from '../../../shared/research/research-remote-launch'
import type {
  ResearchRemotePhase,
  ResearchRemoteRunLaunch
} from '../../../shared/research/research-remote-run'
import { HOST_WRITE_CHUNK_BYTES, type ResearchHostOps } from './research-host-ops'
import {
  ResearchRemoteRefusal,
  type ResearchRemoteHarness,
  type ResearchRemoteRunDeps
} from './research-remote-run-deps'
import {
  homeRecordRoot,
  readHomeProposalState,
  recordOf,
  updateHomeRunManifest
} from './research-remote-run-home'

/** The steps of a launch that touch a server or the home Run, apart from the order they run in. */

export async function installHarness(
  ops: ResearchHostOps,
  base: string,
  harness: ResearchRemoteHarness
): Promise<string> {
  const directory = remoteHarnessDirectory(base, harness.hash)
  const cli = `${directory}/cli.mjs`
  if ((await ops.size(cli)) !== null) {
    return cli
  }
  const archive = await harness.archive()
  const tarball = `${directory}.tgz`
  for (let offset = 0; offset < archive.length; offset += HOST_WRITE_CHUNK_BYTES) {
    await ops.writeChunk(
      tarball,
      archive.subarray(offset, offset + HOST_WRITE_CHUNK_BYTES),
      offset > 0
    )
  }
  const staging = quotePosixShell(`${directory}.unpack`)
  const final = quotePosixShell(directory)
  const unpacked = await ops.exec(
    `rm -rf ${staging} && mkdir -p ${staging} && tar -xzf ${quotePosixShell(tarball)} -C ${staging} && rm -f ${quotePosixShell(tarball)} && { [ -d ${final} ] && rm -rf ${staging} || mv ${staging} ${final}; }`,
    120_000
  )
  if (!unpacked.ok) {
    throw new Error(`Could not install the research harness on ${ops.label}: ${unpacked.message}`)
  }
  if ((await ops.size(cli)) === null) {
    throw new Error(`The research harness did not unpack on ${ops.label}.`)
  }
  return cli
}

/** The phase and the one fact that changed with it, written into the home Run. */
export async function writeRemotePhase(
  deps: Pick<ResearchRemoteRunDeps, 'home'>,
  manifestPath: string,
  phase: ResearchRemotePhase,
  extra: Record<string, unknown> = {}
): Promise<void> {
  await updateHomeRunManifest(deps.home.ops, manifestPath, (manifest) => ({
    ...manifest,
    remote: { ...recordOf(manifest.remote), phase, ...extra }
  }))
}

export async function markHomeRunFailed(
  deps: Pick<ResearchRemoteRunDeps, 'now' | 'home'>,
  manifestPath: string,
  message: string
): Promise<void> {
  const now = deps.now().toISOString()
  await updateHomeRunManifest(deps.home.ops, manifestPath, (manifest) => ({
    ...manifest,
    execution: {
      state: 'failed',
      reportedBy: 'manifest',
      observedAt: now,
      exitCode: null,
      source: 'aster-remote',
      evidence: 'launch-failed'
    },
    launch: { ...recordOf(manifest.launch), finishedAt: now },
    remote: {
      ...recordOf(manifest.remote),
      phase: 'failed-to-start',
      error: message.slice(0, 1000)
    }
  }))
}

/**
 * The person's approval of this exact placement, when it needed one: an approved proposal in the
 * home project's own ledger, decided by the user, for the same server, GPUs and time.
 */
export async function requireApproval(
  deps: Pick<ResearchRemoteRunDeps, 'home'>,
  launch: ResearchRemoteRunLaunch,
  server: string
): Promise<void> {
  if (!launch.proposal) {
    throw new ResearchRemoteRefusal(
      `Running ${launch.gpus} GPU${launch.gpus === 1 ? '' : 's'} for ${launch.timeLimit} on another server needs the person's decision first, and no approved proposal was given.`
    )
  }
  const root = await homeRecordRoot(deps.home.ops, launch.project)
  const proposal = await readHomeProposalState(deps.home.ops, {
    project: launch.project,
    root,
    experiment: launch.experiment,
    id: launch.proposal
  })
  const placement = recordOf(proposal.placement)
  const matches =
    typeof placement.server === 'string' &&
    placement.server.toLowerCase() === server.toLowerCase() &&
    placement.gpus === launch.gpus &&
    placement.timeLimit === launch.timeLimit
  if (
    !proposal.found ||
    proposal.state !== 'approved' ||
    proposal.decidedBy !== 'user' ||
    !matches
  ) {
    throw new ResearchRemoteRefusal(
      `${launch.proposal} is not an approval from the person for this placement (${proposal.found ? proposal.state : 'not found'}).`
    )
  }
}

/** Removes the staging folder the harness left on the home host, once the code has been carried. */
export async function removeHomeStage(
  deps: Pick<ResearchRemoteRunDeps, 'home'>,
  stage: string
): Promise<void> {
  // Why the check: the path came in with the request, and only a staging folder may be removed.
  if (!/\/remote-runs\/[^/]+$/.test(stage)) {
    return
  }
  await deps.home.ops.exec(`rm -rf ${quotePosixShell(stage)}`, 30_000).catch(() => undefined)
}
