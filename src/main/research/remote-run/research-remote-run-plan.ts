import { placementServerFromSample } from '../../../shared/research/research-remote-capacity'
import {
  describeResearchHostEnv,
  findResearchHostEntry,
  type ResearchHostEntry
} from '../../../shared/research/research-remote-hosts'
import { remoteProjectRoot } from '../../../shared/research/research-remote-launch'
import {
  buildRemotePreflightCommand,
  judgeRemotePreflight,
  parseRemotePreflightOutput
} from '../../../shared/research/research-remote-preflight'
import {
  parseTimeLimitSeconds,
  REMOTE_RUN_APPROVAL_GPUS,
  REMOTE_RUN_APPROVAL_SECONDS,
  remoteProjectFolderName,
  remoteRunDirectory,
  researchRemoteApprovalReasons,
  type ResearchPlacementServer,
  type ResearchRemoteCheck,
  type ResearchRemoteDataCheck,
  type ResearchRemoteRunPlanResult,
  type ResearchRemoteRunRequest
} from '../../../shared/research/research-remote-run'
import type { ResearchComputeSample } from '../../../shared/research/research-compute-probe'
import type { ResearchRemoteRunDeps, ResearchRemoteTarget } from './research-remote-run-deps'
import { homeRecordRoot, readHomeHostsFile } from './research-remote-run-home'

const PREFLIGHT_TIMEOUT_MS = 90_000

function refused(...refusals: string[]): ResearchRemoteRunPlanResult {
  return { plan: null, refusals }
}

/** A sample that says only that the server could not be read. */
function unreadableSample(targetId: string, message: string): ResearchComputeSample {
  return {
    targetId,
    capturedAt: new Date().toISOString(),
    status: 'error',
    via: null,
    message,
    remoteUser: null,
    gpu: { status: 'missing', message: null, devices: [], processes: [] },
    slurm: {
      status: 'missing',
      message: null,
      version: null,
      jobs: [],
      queue: [],
      queueTruncated: false,
      nodes: []
    },
    resolvedWorkspacePaths: {}
  }
}

async function readServer(
  deps: ResearchRemoteRunDeps,
  input: {
    target: ResearchRemoteTarget
    home: boolean
    chosen: boolean
    request: ResearchRemoteRunRequest
    workDirectory: string
  }
): Promise<{ server: ResearchPlacementServer; sample: ResearchComputeSample }> {
  const { target, request } = input
  const sample = await deps
    .sample(target.id)
    .catch((error: unknown) =>
      unreadableSample(target.id, error instanceof Error ? error.message : String(error))
    )
  const budget = await deps.budget(target.id).catch(() => null)
  const draft = placementServerFromSample({
    name: target.label,
    targetId: target.id,
    home: input.home,
    chosen: input.chosen,
    sample,
    waitSeconds: 0,
    budget
  })
  // Why only when GPUs are short: a server with room starts it now, and asking SLURM costs a call.
  const needsEstimate =
    draft.state === 'ok' &&
    draft.slurm &&
    request.gpus > 0 &&
    (draft.gpusFree === null || draft.gpusFree < request.gpus)
  const waitSeconds = needsEstimate
    ? await deps.estimateWait(target.id, request, input.workDirectory).catch(() => null)
    : draft.state === 'ok'
      ? 0
      : null
  const server = placementServerFromSample({
    name: target.label,
    targetId: target.id,
    home: input.home,
    chosen: input.chosen,
    sample,
    waitSeconds,
    budget
  })
  return { server, sample }
}

/**
 * Where this Run would go and what is true there: how the servers compare, what the target's
 * environment looks like, and every reason the launch would be refused. It changes nothing on
 * any server, so `--dry-run` is exactly this.
 */
export async function planRemoteRun(
  deps: ResearchRemoteRunDeps,
  request: ResearchRemoteRunRequest
): Promise<ResearchRemoteRunPlanResult> {
  const { home } = deps
  const root = await homeRecordRoot(home.ops, request.project)
  const hosts = await readHomeHostsFile(home.ops, request.project, root)
  if (!hosts.ok) {
    return refused(hosts.message)
  }
  const target = deps.findTarget(request.server)
  if (!target) {
    return refused(
      `Aster has no SSH server named "${request.server}". Use the name shown in Aster → Compute.`
    )
  }
  const found = findResearchHostEntry(hosts.document, [
    request.server,
    target.label,
    target.configHost,
    target.id
  ])
  if (!found) {
    return refused(
      `${target.label} is not in ${root}/hosts.json, so this project may not run there. Ask the person to add it.`
    )
  }
  if (home.targetId !== null && target.id === home.targetId) {
    return refused(`${target.label} is the server you are on. Run it here with run exec.`)
  }
  const entry: ResearchHostEntry = found.entry
  const refusals: string[] = []
  const timeSeconds = parseTimeLimitSeconds(request.timeLimit)
  if (timeSeconds === null) {
    refusals.push(
      `--time "${request.timeLimit}" is not a time limit. Use minutes, H:MM:SS or D-HH:MM:SS.`
    )
  }
  const datasets: { id: string; path: string }[] = []
  for (const id of request.data) {
    const path = entry.datasets[id]
    if (path) {
      datasets.push({ id, path })
    } else {
      refusals.push(
        `Dataset "${id}" has no path for ${target.label} in ${root}/hosts.json. Aster never copies a dataset by itself: ask the person where it is on ${target.label}.`
      )
    }
  }
  const runDirectory = remoteRunDirectory(
    entry.base,
    remoteProjectFolderName(request.project),
    request.runId
  )
  const workDirectory = entry.base

  // The others in the comparison: where the agent is, and every other server the project names.
  const names = new Map<string, ResearchRemoteTarget>()
  const homeTarget = home.targetId
    ? (deps.listTargets().find((item) => item.id === home.targetId) ?? null)
    : null
  if (homeTarget) {
    names.set(homeTarget.id, homeTarget)
  }
  names.set(target.id, target)
  for (const name of Object.keys(hosts.document.servers)) {
    const other = deps.findTarget(name)
    if (other && !names.has(other.id)) {
      names.set(other.id, other)
    }
  }
  const reads = await Promise.all(
    [...names.values()].map((item) =>
      readServer(deps, {
        target: item,
        home: item.id === home.targetId,
        chosen: item.id === target.id,
        request,
        workDirectory
      })
    )
  )
  const chosenRead = reads.find((read) => read.server.chosen)
  const targetSample = chosenRead?.sample
  const servers = reads.map((read) => read.server)

  const checks: ResearchRemoteCheck[] = []
  let data: ResearchRemoteDataCheck[] = []
  if (!targetSample || targetSample.status !== 'ok') {
    refusals.push(
      `${target.label} could not be read: ${targetSample?.message ?? 'it did not answer'}. Connect it in Aster → Compute and try again.`
    )
  } else {
    const slurm = targetSample.slurm.status === 'ok'
    const ops = deps.opsFor(target.id, target.label)
    const result = await ops.exec(
      buildRemotePreflightCommand({
        base: entry.base,
        env: entry.env,
        needsGpu: request.gpus > 0,
        datasets
      }),
      PREFLIGHT_TIMEOUT_MS
    )
    if (!result.ok) {
      refusals.push(`The check on ${target.label} did not run: ${result.message}`)
    } else {
      const judged = judgeRemotePreflight(parseRemotePreflightOutput(result.stdout), {
        server: target.label,
        gpus: request.gpus,
        slurm,
        envLabel: describeResearchHostEnv(entry.env),
        datasets,
        base: entry.base
      })
      checks.push(...judged.checks)
      data = judged.data
      refusals.push(...judged.refusals)
    }
  }

  const reasons = researchRemoteApprovalReasons({
    gpus: request.gpus,
    timeSeconds: timeSeconds ?? 0
  })
  return {
    plan: {
      server: target.label,
      targetId: target.id,
      base: entry.base,
      runDirectory,
      projectRoot: remoteProjectRoot(runDirectory, request.projectSubdir),
      launcher: targetSample?.slurm.status === 'ok' ? 'slurm' : 'detached',
      env: describeResearchHostEnv(entry.env),
      approval: {
        needed: reasons.length > 0,
        reasons,
        limits: { gpus: REMOTE_RUN_APPROVAL_GPUS, seconds: REMOTE_RUN_APPROVAL_SECONDS }
      },
      servers,
      checks,
      data,
      readAt: deps.now().toISOString()
    },
    refusals
  }
}
