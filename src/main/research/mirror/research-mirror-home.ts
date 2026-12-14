import { CLI_NAME } from '../../../shared/product-brand'
import { placementServerFromSample } from '../../../shared/research/research-remote-capacity'
import { describeResearchHostEnv } from '../../../shared/research/research-remote-hosts'
import { remoteProjectRoot } from '../../../shared/research/research-remote-launch'
import {
  REMOTE_RUN_APPROVAL_GPUS,
  REMOTE_RUN_APPROVAL_SECONDS,
  parseTimeLimitSeconds,
  researchRemoteApprovalReasons,
  type ResearchRemoteRunCancelled,
  type ResearchRemoteRunLaunch,
  type ResearchRemoteRunLaunched,
  type ResearchRemoteRunPlan,
  type ResearchRemoteRunPlanResult,
  type ResearchRemoteRunRequest
} from '../../../shared/research/research-remote-run'
import type {
  ResearchMirrorCancelResult,
  ResearchMirrorPreflight
} from '../../../shared/research/research-mirror'
import type { ResearchComputeSample } from '../../../shared/research/research-compute-probe'
import type { ResearchHostOps } from '../remote-run/research-host-ops'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import { homeRecordRoot, homeRunFiles } from '../remote-run/research-remote-run-home'
import { requireApproval } from '../remote-run/research-remote-run-ship'
import type { ResearchRemoteActiveRun } from '../remote-run/research-remote-run-store'
import { mirrorRunDirectory } from './research-mirror-paths'
import type { HomeMirror, ResearchMirrorPeer } from './research-mirror-peer-client'
import { carryOutMirrorLaunch } from './research-mirror-ship'
import type { ResearchMirrorStore } from './research-mirror-store'

/**
 * The home end of a mirror (server A, where the agent and the project are). It does what the
 * desktop did in phase 1 (plan, the person's approval, carrying the code, starting the Run),
 * but through the person's relay to a target that accepts only this mirror.
 */
export type ResearchMirrorHomeDeps = {
  now(): Date
  /** This server's files and shell, where the project and its Run records are. */
  home: ResearchHostOps
  store: ResearchMirrorStore
  /** The relay this server joined, or null when its relay (phone access) is off. */
  relayUrl(): string | null
  /** Throws a refusal when the mirror is not on this server's own relay. */
  peer(mirror: HomeMirror): ResearchMirrorPeer
  sampleHome(): Promise<ResearchComputeSample>
  register(run: ResearchRemoteActiveRun): Promise<void>
}

const PREFLIGHT_TIMEOUT_MS = 3 * 60_000

/** The mirror registered here for this project and server, if any. */
export async function findHomeMirror(
  store: ResearchMirrorStore,
  request: Pick<ResearchRemoteRunRequest, 'project' | 'server'>
): Promise<HomeMirror | null> {
  const project = request.project.replace(/\/+$/, '')
  const server = request.server.toLowerCase()
  return (
    (await store.list()).find(
      (mirror): mirror is HomeMirror =>
        mirror.role === 'home' &&
        mirror.project.homePath.replace(/\/+$/, '') === project &&
        (mirror.target.label.toLowerCase() === server || mirror.id === request.server)
    ) ?? null
  )
}

function homeDeps(deps: ResearchMirrorHomeDeps, mirror: HomeMirror) {
  return { now: deps.now, home: { ops: deps.home, targetId: null, label: mirror.home.label } }
}

/** `--dry-run` and the check before a launch, through the mirror; changes nothing anywhere. */
export async function planMirrorRun(
  deps: ResearchMirrorHomeDeps,
  mirror: HomeMirror,
  request: ResearchRemoteRunRequest
): Promise<ResearchRemoteRunPlanResult> {
  const refusals: string[] = []
  const timeSeconds = parseTimeLimitSeconds(request.timeLimit)
  if (timeSeconds === null) {
    refusals.push(
      `--time "${request.timeLimit}" is not a time limit. Use minutes, H:MM:SS or D-HH:MM:SS.`
    )
  }
  const peer = deps.peer(mirror)
  let preflight: ResearchMirrorPreflight | null = null
  try {
    preflight = await peer.call<ResearchMirrorPreflight>(
      'researchMirror.peer.preflight',
      {
        mirrorId: mirror.id,
        gpus: request.gpus,
        timeLimit: request.timeLimit,
        ...(request.partition ? { partition: request.partition } : {}),
        data: request.data
      },
      PREFLIGHT_TIMEOUT_MS
    )
    refusals.push(...preflight.refusals)
  } catch (error) {
    refusals.push(error instanceof Error ? error.message : String(error))
  }
  const homeSample = await deps.sampleHome().catch(() => null)
  const homeRow = placementServerFromSample({
    name: mirror.home.label,
    targetId: null,
    home: true,
    chosen: false,
    sample: homeSample,
    message: homeSample ? null : 'did not answer',
    waitSeconds: null,
    budget: null
  })
  const runDirectory = mirrorRunDirectory(mirror, request.runId)
  const reasons = researchRemoteApprovalReasons({
    gpus: request.gpus,
    timeSeconds: timeSeconds ?? 0
  })
  const plan: ResearchRemoteRunPlan = {
    server: mirror.target.label,
    targetId: mirror.id,
    base: mirror.base,
    runDirectory,
    projectRoot: remoteProjectRoot(runDirectory, request.projectSubdir),
    launcher: preflight?.launcher ?? 'detached',
    env: describeResearchHostEnv(mirror.env),
    approval: {
      needed: reasons.length > 0,
      reasons,
      limits: { gpus: REMOTE_RUN_APPROVAL_GPUS, seconds: REMOTE_RUN_APPROVAL_SECONDS }
    },
    servers: preflight ? [homeRow, preflight.capacity] : [homeRow],
    checks: preflight?.checks ?? [],
    data: preflight?.data ?? [],
    readAt: deps.now().toISOString()
  }
  return { plan, refusals, route: 'relay', registration: null }
}

/**
 * Accepts a launch once the plan and the approval allow it, then carries the code over and
 * starts it in the background; the home Run's record follows each step.
 */
export async function launchMirrorRun(
  deps: ResearchMirrorHomeDeps,
  mirror: HomeMirror,
  launch: ResearchRemoteRunLaunch
): Promise<{ accepted: ResearchRemoteRunLaunched; work: Promise<void> }> {
  const { plan, refusals } = await planMirrorRun(deps, mirror, launch)
  if (!plan || refusals.length > 0) {
    throw new ResearchRemoteRefusal(refusals.join('\n'))
  }
  if (plan.approval.needed) {
    await requireApproval(homeDeps(deps, mirror), launch, plan.server)
  }
  const root = await homeRecordRoot(deps.home, launch.project)
  const files = homeRunFiles({
    project: launch.project,
    root,
    experiment: launch.experiment,
    runId: launch.runId
  })
  const run = `${launch.experiment}/${launch.runId}`
  const accepted: ResearchRemoteRunLaunched = {
    run,
    server: plan.server,
    runDirectory: plan.runDirectory,
    projectRoot: plan.projectRoot,
    launcher: plan.launcher,
    phase: 'shipping',
    route: 'relay',
    watchCommand: `${CLI_NAME} research watch --run ${run} --on exit`
  }
  const work = carryOutMirrorLaunch(deps, mirror, launch, { plan, files, root })
  return { accepted, work }
}

/** `run cancel` for a Run that went through a mirror. */
export async function cancelMirrorRun(
  deps: Pick<ResearchMirrorHomeDeps, 'peer'>,
  mirror: HomeMirror,
  run: { experiment: string; runId: string }
): Promise<ResearchRemoteRunCancelled> {
  const result = await deps
    .peer(mirror)
    .call<ResearchMirrorCancelResult>('researchMirror.peer.cancel', {
      mirrorId: mirror.id,
      runId: run.runId
    })
  return {
    run: `${run.experiment}/${run.runId}`,
    server: mirror.target.label,
    route: 'relay',
    state: result.state,
    how: result.how
  }
}
