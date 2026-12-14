import { Buffer } from 'node:buffer'
import { placementServerFromSample } from '../../../shared/research/research-remote-capacity'
import { describeResearchHostEnv } from '../../../shared/research/research-remote-hosts'
import {
  REMOTE_BUNDLE_FILE,
  REMOTE_PATCH_FILE
} from '../../../shared/research/research-remote-launch'
import {
  buildRemotePreflightCommand,
  judgeRemotePreflight,
  parseRemotePreflightOutput
} from '../../../shared/research/research-remote-preflight'
import {
  parseTimeLimitSeconds,
  REMOTE_RUN_MAX_BUNDLE_BYTES
} from '../../../shared/research/research-remote-run'
import {
  researchMirrorPreflightParamsSchema,
  researchMirrorUploadParamsSchema,
  type ResearchMirror,
  type ResearchMirrorPreflight,
  type ResearchMirrorRecord
} from '../../../shared/research/research-mirror'
import {
  buildSlurmSubmitCommand,
  parseSlurmSubmitOutput,
  researchSlurmJobRequestSchema
} from '../../../shared/research/research-slurm-actions'
import { RESEARCH_RECORD_ROOTS } from '../../../shared/research/research-run-reference'
import type { ResearchComputeSample } from '../../../shared/research/research-compute-probe'
import type { ResearchHostOps } from '../remote-run/research-host-ops'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import { homeRunFiles } from '../remote-run/research-remote-run-home'
import { existingRunDirectory, createFreshRunDirectory } from './research-mirror-paths'
import type { ResearchMirrorStore } from './research-mirror-store'
import type {
  ResearchMirrorProcesses,
  ResearchMirrorTargetRun,
  ResearchMirrorTargetRuns
} from './research-mirror-supervisor'

/**
 * The target end of a mirror (server B). Every call names a mirror and comes from the one server
 * the person registered for it; everything it touches is a fixed file of a Run inside the
 * mirror's folder. Nothing here runs a command the caller wrote, except the Run's own argv,
 * which the harness runs inside the mirror as a recorded Run.
 */
export type ResearchMirrorTargetDeps = {
  now(): Date
  store: ResearchMirrorStore
  runs: ResearchMirrorTargetRuns
  processes: ResearchMirrorProcesses
  /** This computer's files and shell. */
  ops: ResearchHostOps
  sample(): Promise<ResearchComputeSample>
  /** The research harness this runtime ships, and the Node that runs it. */
  harness(): { cli: string; node: string } | null
}

const PREFLIGHT_TIMEOUT_MS = 90_000
const WHERE = 'the mirror registration (Settings → Research on the desktop)'

export type TargetMirror = Extract<ResearchMirrorRecord, { role: 'target' }>

/** The mirror this call names, if the caller is the server it was registered for. */
export async function requireTargetMirror(
  deps: Pick<ResearchMirrorTargetDeps, 'store'>,
  mirrorId: string,
  callerDeviceId: string | undefined
): Promise<TargetMirror> {
  const mirror = (await deps.store.list()).find(
    (item): item is TargetMirror => item.id === mirrorId && item.role === 'target'
  )
  if (!mirror) {
    throw new ResearchRemoteRefusal(
      `This server has no mirror ${mirrorId}; it was never registered here or the person revoked it.`
    )
  }
  if (!callerDeviceId || callerDeviceId !== mirror.peerDeviceId) {
    throw new ResearchRemoteRefusal(`Mirror ${mirrorId} was registered for another server.`)
  }
  return mirror
}

/** The limits the person set on the mirror, which hold whatever the home server approved. */
export function mirrorLimitRefusals(
  mirror: ResearchMirror,
  input: { gpus: number; timeLimit: string; data: readonly string[] }
): string[] {
  const refusals: string[] = []
  const seconds = parseTimeLimitSeconds(input.timeLimit)
  if (seconds === null) {
    refusals.push(`--time "${input.timeLimit}" is not a time limit.`)
  }
  if (mirror.maxGpus !== null && input.gpus > mirror.maxGpus) {
    refusals.push(
      `The mirror on ${mirror.target.label} allows at most ${mirror.maxGpus} GPU${mirror.maxGpus === 1 ? '' : 's'} per Run.`
    )
  }
  if (mirror.maxHours !== null && seconds !== null && seconds > mirror.maxHours * 3600) {
    refusals.push(
      `The mirror on ${mirror.target.label} allows Runs of at most ${mirror.maxHours} h.`
    )
  }
  for (const id of input.data) {
    if (!mirror.datasets[id]) {
      refusals.push(
        `Dataset "${id}" is not registered for the mirror on ${mirror.target.label}. Aster never copies a dataset: ask the person to add its path to the mirror.`
      )
    }
  }
  return refusals
}

export function mirrorDatasets(
  mirror: ResearchMirror,
  ids: readonly string[]
): { id: string; path: string }[] {
  return ids.flatMap((id) => (mirror.datasets[id] ? [{ id, path: mirror.datasets[id] }] : []))
}

export function targetRunFiles(
  run: Pick<ResearchMirrorTargetRun, 'projectRoot' | 'experiment' | 'runId'>
) {
  return homeRunFiles({
    project: run.projectRoot,
    root: RESEARCH_RECORD_ROOTS[0],
    experiment: run.experiment,
    runId: run.runId
  })
}

export async function preflightMirrorRun(
  deps: ResearchMirrorTargetDeps,
  params: unknown,
  callerDeviceId: string | undefined
): Promise<ResearchMirrorPreflight> {
  const request = researchMirrorPreflightParamsSchema.parse(params)
  const mirror = await requireTargetMirror(deps, request.mirrorId, callerDeviceId)
  const server = mirror.target.label
  const refusals = mirrorLimitRefusals(mirror, request)
  const harness = deps.harness()
  if (!harness) {
    refusals.push(
      `The Aster runtime on ${server} has no research harness; update it from the desktop.`
    )
  }
  const sample = await deps.sample()
  const slurm = sample.status === 'ok' && sample.slurm.status === 'ok'
  const capacity = placementServerFromSample({
    name: server,
    targetId: null,
    home: false,
    chosen: true,
    sample,
    waitSeconds: 0,
    budget: null
  })
  const waitSeconds =
    slurm && request.gpus > 0 && (capacity.gpusFree === null || capacity.gpusFree < request.gpus)
      ? await estimateWait(deps, mirror, request)
      : capacity.state === 'ok'
        ? 0
        : null
  const datasets = mirrorDatasets(mirror, request.data)
  const result = await deps.ops.exec(
    buildRemotePreflightCommand({
      base: mirror.base,
      env: mirror.env,
      needsGpu: request.gpus > 0,
      datasets
    }),
    PREFLIGHT_TIMEOUT_MS
  )
  let checks: ResearchMirrorPreflight['checks'] = []
  let data: ResearchMirrorPreflight['data'] = []
  if (!result.ok) {
    refusals.push(`The check on ${server} did not run: ${result.message}`)
  } else {
    const read = parseRemotePreflightOutput(result.stdout)
    // Why: the harness runs on this runtime's own Node, so a missing `node` on the PATH is fine.
    const judged = judgeRemotePreflight(
      { ...read, node: read.node ?? (harness ? `${process.version} (Aster's own)` : null) },
      {
        server,
        gpus: request.gpus,
        slurm,
        envLabel: describeResearchHostEnv(mirror.env),
        datasets,
        base: mirror.base,
        where: WHERE
      }
    )
    checks = judged.checks
    data = judged.data
    refusals.push(...judged.refusals)
  }
  return {
    server,
    launcher: slurm ? 'slurm' : 'detached',
    capacity: placementServerFromSample({
      name: server,
      targetId: null,
      home: false,
      chosen: true,
      sample,
      waitSeconds,
      budget: null
    }),
    checks,
    data,
    refusals
  }
}

async function estimateWait(
  deps: ResearchMirrorTargetDeps,
  mirror: TargetMirror,
  request: { gpus: number; timeLimit: string; partition?: string }
): Promise<number | null> {
  const job = researchSlurmJobRequestSchema.safeParse({
    workDir: mirror.base,
    run: { kind: 'command', command: 'true' },
    gpus: request.gpus,
    timeLimit: request.timeLimit,
    partition: request.partition
  })
  if (!job.success) {
    return null
  }
  const result = await deps.ops.exec(buildSlurmSubmitCommand(job.data, true), 30_000)
  if (!result.ok) {
    return null
  }
  const parsed = parseSlurmSubmitOutput(result.stdout, true)
  const start = parsed.estimate ? Date.parse(parsed.estimate.startTime) : Number.NaN
  return Number.isFinite(start)
    ? Math.max(0, Math.round((start - deps.now().getTime()) / 1000))
    : null
}

/** One piece of the code bundle (or patch), appended in order; the first piece makes the Run's folder. */
export async function uploadMirrorRun(
  deps: ResearchMirrorTargetDeps,
  params: unknown,
  callerDeviceId: string | undefined
): Promise<{ size: number }> {
  const request = researchMirrorUploadParamsSchema.parse(params)
  const mirror = await requireTargetMirror(deps, request.mirrorId, callerDeviceId)
  if (await deps.runs.find(mirror.id, request.runId)) {
    throw new ResearchRemoteRefusal(`Run ${request.runId} was already started on this mirror.`)
  }
  const fresh = request.file === 'bundle' && request.offset === 0
  const directory = fresh
    ? await createFreshRunDirectory(mirror, request.runId)
    : await existingRunDirectory(mirror, request.runId)
  if (!directory) {
    throw new ResearchRemoteRefusal(`Run ${request.runId} has no folder on this mirror yet.`)
  }
  const path = `${directory}/${request.file === 'bundle' ? REMOTE_BUNDLE_FILE : REMOTE_PATCH_FILE}`
  const size = (await deps.ops.size(path)) ?? 0
  if (request.offset > 0 && request.offset !== size) {
    throw new ResearchRemoteRefusal(
      `The upload of Run ${request.runId} is out of order (${size} bytes here, piece at ${request.offset}).`
    )
  }
  const data = Buffer.from(request.data, 'base64')
  if (request.offset + data.length > REMOTE_RUN_MAX_BUNDLE_BYTES) {
    throw new ResearchRemoteRefusal('The code bundle is larger than a mirror takes.')
  }
  await deps.ops.writeChunk(path, data, request.offset > 0)
  return { size: request.offset + data.length }
}
