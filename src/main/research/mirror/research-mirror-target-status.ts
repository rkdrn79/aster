import { Buffer } from 'node:buffer'
import { buildArtifactListCommand } from '../../../shared/research/research-remote-launch'
import {
  researchMirrorReadParamsSchema,
  researchMirrorRunParamsSchema,
  type ResearchMirrorCancelResult,
  type ResearchMirrorRead,
  type ResearchMirrorRunStatus
} from '../../../shared/research/research-mirror'
import {
  buildSlurmCancelCommand,
  parseSlurmCancelOutput
} from '../../../shared/research/research-slurm-actions'
import {
  buildSlurmJobTrackingCommand,
  isTerminalResearchJobState,
  parseSlurmJobTrackingOutput
} from '../../../shared/research/research-slurm-accounting'
import { launchLogTail } from '../remote-run/research-remote-run-copy'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import type { ResearchMirrorTargetRun } from './research-mirror-supervisor'
import {
  requireTargetMirror,
  targetRunFiles,
  type ResearchMirrorTargetDeps,
  type TargetMirror
} from './research-mirror-target'

/** What the home server reads about a Run on the target, and how it stops one. */

const ARTIFACT_LIMIT = 200
const START_GRACE_MS = 2 * 60_000

async function requireTargetRun(
  deps: ResearchMirrorTargetDeps,
  params: unknown,
  callerDeviceId: string | undefined
): Promise<{ mirror: TargetMirror; run: ResearchMirrorTargetRun }> {
  const request = researchMirrorRunParamsSchema.parse(params)
  const mirror = await requireTargetMirror(deps, request.mirrorId, callerDeviceId)
  const run = await deps.runs.find(mirror.id, request.runId)
  if (!run) {
    throw new ResearchRemoteRefusal(`Run ${request.runId} was never started on this mirror.`)
  }
  return { mirror, run }
}

function terminalState(manifest: string | null): boolean {
  if (!manifest) {
    return false
  }
  try {
    const state: unknown = JSON.parse(manifest)?.execution?.state
    return state === 'succeeded' || state === 'failed' || state === 'cancelled'
  } catch {
    return false
  }
}

/** The exit code the launch script left, once its harness has returned. */
async function recordedExit(
  deps: ResearchMirrorTargetDeps,
  run: ResearchMirrorTargetRun
): Promise<number | null> {
  if (run.exitCode !== null) {
    return run.exitCode
  }
  const text = await deps.ops.readText(`${run.runDirectory}/exit.code`, 64)
  const code = text === null ? Number.NaN : Number(text.trim())
  if (!Number.isInteger(code)) {
    return null
  }
  await deps.runs.update(run.mirrorId, run.runId, (current) => ({
    ...current,
    exitCode: code,
    endedAt: current.endedAt ?? deps.now().toISOString()
  }))
  return code
}

async function observe(deps: ResearchMirrorTargetDeps, run: ResearchMirrorTargetRun) {
  if (run.launcher === 'slurm' && run.jobId) {
    const result = await deps.ops.exec(buildSlurmJobTrackingCommand([run.jobId]), 30_000)
    const observed = result.ok
      ? (parseSlurmJobTrackingOutput(result.stdout).jobs.get(run.jobId) ?? null)
      : null
    return {
      job: observed
        ? {
            state: observed.state,
            rawState: observed.rawState,
            reason: observed.reason,
            exitCode: observed.exitCode
          }
        : null,
      alive: observed ? !isTerminalResearchJobState(observed.state) : null
    }
  }
  if (run.pid === null) {
    // Why: a runtime that stopped between recording the Run and starting it never started it.
    const stale = deps.now().getTime() - Date.parse(run.startedAt) > START_GRACE_MS
    return { job: null, alive: run.launcher === 'detached' && stale ? false : null }
  }
  const alive = await deps.processes.isRunning(run.pid, run.script)
  if (!alive) {
    await recordedExit(deps, run)
  }
  return { job: null, alive }
}

export async function mirrorRunStatus(
  deps: ResearchMirrorTargetDeps,
  params: unknown,
  callerDeviceId: string | undefined
): Promise<ResearchMirrorRunStatus> {
  const { run } = await requireTargetRun(deps, params, callerDeviceId)
  const files = targetRunFiles(run)
  const manifest = await deps.ops.readText(files.manifest, 1024 * 1024)
  const { job, alive } = await observe(deps, run)
  const ended = terminalState(manifest) || alive === false
  let artifacts: string[] | null = null
  if (ended) {
    const listed = await deps.ops.exec(
      buildArtifactListCommand(`${files.dir}/artifacts`, ARTIFACT_LIMIT),
      30_000
    )
    artifacts = listed.ok
      ? listed.stdout
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
      : null
  }
  return {
    manifest,
    job,
    alive,
    digestReady: (await deps.ops.size(files.digest)) !== null,
    summaryReady: (await deps.ops.size(files.summary)) !== null,
    launchLogTail: await launchLogTail(deps.ops, run),
    artifacts
  }
}

/** A fixed file of the Run, by name: there is no way to ask for any other path. */
export async function readMirrorRun(
  deps: ResearchMirrorTargetDeps,
  params: unknown,
  callerDeviceId: string | undefined
): Promise<ResearchMirrorRead> {
  const request = researchMirrorReadParamsSchema.parse(params)
  const { run } = await requireTargetRun(
    deps,
    { mirrorId: request.mirrorId, runId: request.runId },
    callerDeviceId
  )
  const path = targetRunFiles(run)[request.file]
  const size = await deps.ops.size(path)
  if (size === null || request.length === 0 || request.offset >= size) {
    return { size, data: '' }
  }
  const chunk = await deps.ops.readChunk(path, request.offset, request.length)
  return { size, data: (chunk ?? Buffer.alloc(0)).toString('base64') }
}

export async function cancelMirrorRun(
  deps: ResearchMirrorTargetDeps,
  params: unknown,
  callerDeviceId: string | undefined
): Promise<ResearchMirrorCancelResult> {
  const { run } = await requireTargetRun(deps, params, callerDeviceId)
  const manifest = await deps.ops.readText(targetRunFiles(run).manifest, 1024 * 1024)
  if (terminalState(manifest)) {
    return { state: 'already-ended', how: null }
  }
  if (run.launcher === 'slurm' && run.jobId) {
    const result = await deps.ops.exec(buildSlurmCancelCommand(run.jobId), 30_000)
    const parsed = parseSlurmCancelOutput(result.ok ? result.stdout : (result.output ?? ''))
    if (!result.ok || !parsed.ok) {
      throw new Error(
        `scancel did not take job ${run.jobId}: ${result.ok ? parsed.message : result.message}`
      )
    }
    return { state: 'cancelling', how: 'scancel' }
  }
  if (run.pid !== null && (await deps.processes.isRunning(run.pid, run.script))) {
    return deps.processes.stop(run.pid)
      ? { state: 'cancelling', how: 'signal' }
      : { state: 'already-ended', how: null }
  }
  return { state: 'already-ended', how: null }
}
