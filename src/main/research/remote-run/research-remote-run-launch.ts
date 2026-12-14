import { CLI_NAME } from '../../../shared/product-brand'
import {
  findResearchHostEntry,
  type ResearchHostEntry
} from '../../../shared/research/research-remote-hosts'
import {
  buildDetachedStartCommand,
  buildRemoteCodeCommand,
  buildRemoteLaunchScript,
  buildRemoteProjectCommand,
  REMOTE_BUNDLE_FILE,
  REMOTE_LAUNCH_LOG,
  REMOTE_LAUNCH_SCRIPT,
  REMOTE_PATCH_FILE,
  REMOTE_REPOSITORY_FOLDER
} from '../../../shared/research/research-remote-launch'
import {
  REMOTE_RUN_MAX_BUNDLE_BYTES,
  remoteProjectFolderName,
  type ResearchRemotePhase,
  type ResearchRemoteRunLaunch,
  type ResearchRemoteRunLaunched,
  type ResearchRemoteRunPlan
} from '../../../shared/research/research-remote-run'
import { copyHostFile } from './research-host-ops'
import type { ResearchRecordRoot } from '../../../shared/research/research-run-reference'
import {
  ResearchRemoteRefusal,
  type ResearchRemoteRunDeps,
  type ResearchRemoteTarget
} from './research-remote-run-deps'
import {
  homeRecordRoot,
  homeRunFiles,
  type HomeRunFiles,
  readHomeHostsFile,
  recordOf,
  updateHomeRunManifest
} from './research-remote-run-home'
import {
  installHarness,
  markHomeRunFailed,
  removeHomeStage,
  requireApproval,
  writeRemotePhase
} from './research-remote-run-ship'
import { planRemoteRun } from './research-remote-run-plan'
import type { ResearchRemoteActiveRun } from './research-remote-run-store'

/** What a launch needs besides the world: where to remember the Run so results come back. */
export type ResearchRemoteLaunchOptions = {
  register(run: ResearchRemoteActiveRun): Promise<void>
}

type PreparedLaunch = {
  root: ResearchRecordRoot
  target: ResearchRemoteTarget
  entry: ResearchHostEntry
  plan: ResearchRemoteRunPlan
  files: HomeRunFiles
}

/**
 * Everything that can refuse a launch before anything is carried anywhere: the plan, the
 * person's approval when it needed one, and that the server is still named in hosts.json.
 */
export async function prepareRemoteLaunch(
  deps: ResearchRemoteRunDeps,
  launch: ResearchRemoteRunLaunch
): Promise<PreparedLaunch> {
  const { plan, refusals } = await planRemoteRun(deps, launch)
  if (!plan || refusals.length > 0) {
    throw new ResearchRemoteRefusal(refusals.join('\n'))
  }
  if (plan.approval.needed) {
    await requireApproval(deps, launch, plan.server)
  }
  const root = await homeRecordRoot(deps.home.ops, launch.project)
  const hosts = await readHomeHostsFile(deps.home.ops, launch.project, root)
  const target = deps.findTarget(launch.server)
  const found =
    hosts.ok && target
      ? findResearchHostEntry(hosts.document, [
          launch.server,
          target.label,
          target.configHost,
          target.id
        ])
      : null
  if (!target || !found) {
    throw new ResearchRemoteRefusal(`${launch.server} is no longer in hosts.json.`)
  }
  return {
    root,
    target,
    entry: found.entry,
    plan,
    files: homeRunFiles({
      project: launch.project,
      root,
      experiment: launch.experiment,
      runId: launch.runId
    })
  }
}

/** What the caller is told when a launch is accepted. */
export function acceptedRemoteLaunch(
  launch: ResearchRemoteRunLaunch,
  prepared: PreparedLaunch
): ResearchRemoteRunLaunched {
  const run = `${launch.experiment}/${launch.runId}`
  return {
    run,
    server: prepared.plan.server,
    runDirectory: prepared.plan.runDirectory,
    projectRoot: prepared.plan.projectRoot,
    launcher: prepared.plan.launcher,
    phase: 'shipping',
    watchCommand: `${CLI_NAME} research watch --run ${run} --on exit`
  }
}

/**
 * Carries the Run to the target and starts it there: ships the harness and the code, writes the
 * launch script, and starts it under SLURM or detached. The home Run's record says every step; a
 * failure marks it failed with the reason, so nothing waits on a Run that never started.
 */
export async function carryOutRemoteLaunch(
  deps: ResearchRemoteRunDeps,
  launch: ResearchRemoteRunLaunch,
  prepared: PreparedLaunch,
  options: ResearchRemoteLaunchOptions
): Promise<void> {
  const { plan, target, entry, files, root } = prepared
  const runRef = `${launch.experiment}/${launch.runId}`
  const ops = deps.opsFor(target.id, target.label)
  const startedAt = deps.now().toISOString()
  try {
    await writeRemotePhase(deps, files.manifest, 'shipping', {
      server: plan.server,
      targetId: target.id,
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
    const harnessCli = await installHarness(ops, plan.base, await deps.harness())

    // Code: the bundle the home host staged, then the patch of a dirty tree.
    await ops.mkdirp(plan.runDirectory)
    await copyHostFile(
      deps.home.ops,
      `${launch.stageDirectory}/${REMOTE_BUNDLE_FILE}`,
      ops,
      `${plan.runDirectory}/${REMOTE_BUNDLE_FILE}`,
      { maxBytes: REMOTE_RUN_MAX_BUNDLE_BYTES }
    )
    if (launch.dirty) {
      await copyHostFile(
        deps.home.ops,
        `${launch.stageDirectory}/${REMOTE_PATCH_FILE}`,
        ops,
        `${plan.runDirectory}/${REMOTE_PATCH_FILE}`
      )
    }
    const cloned = await ops.exec(
      buildRemoteCodeCommand({
        runDirectory: plan.runDirectory,
        commit: launch.commit,
        patch: launch.dirty
      }),
      180_000
    )
    if (!cloned.ok) {
      throw new Error(`Could not unpack the code on ${plan.server}: ${cloned.message}`)
    }
    if (!cloned.stdout.trim().toLowerCase().startsWith(launch.commit.toLowerCase())) {
      throw new Error(
        `${plan.server} checked out ${cloned.stdout.trim().slice(0, 12)}, not ${launch.commit.slice(0, 12)}.`
      )
    }
    const prepared_ = await ops.exec(
      buildRemoteProjectCommand({
        harnessCli,
        projectRoot: plan.projectRoot,
        experiment: launch.experiment
      }),
      60_000
    )
    if (!prepared_.ok) {
      throw new Error(`Could not set up the Run's records on ${plan.server}: ${prepared_.message}`)
    }

    const script = buildRemoteLaunchScript({
      runRef,
      runDirectory: plan.runDirectory,
      server: plan.server,
      projectRoot: plan.projectRoot,
      cwd: launch.cwd
        ? `${plan.runDirectory}/${REMOTE_REPOSITORY_FOLDER}/${launch.cwd.replace(/^\/+/, '')}`
        : `${plan.runDirectory}/${REMOTE_REPOSITORY_FOLDER}`,
      harnessCli,
      env: entry.env,
      datasets: plan.data.flatMap((item) => (item.path ? [{ id: item.id, path: item.path }] : [])),
      runId: launch.runId,
      experiment: launch.experiment,
      name: launch.name,
      execArgs: launch.execArgs,
      argv: launch.argv
    })
    const scriptPath = `${plan.runDirectory}/${REMOTE_LAUNCH_SCRIPT}`
    await ops.writeText(scriptPath, script)

    let jobId: string | null = null
    let pid: number | null = null
    let phase: ResearchRemotePhase = 'running'
    if (plan.launcher === 'slurm') {
      const submitted = await deps.slurmSubmit({
        targetId: target.id,
        workDirectory: plan.runDirectory,
        script: scriptPath,
        jobName: `aster-${launch.runId}`.slice(0, 128),
        gpus: launch.gpus,
        timeLimit: launch.timeLimit,
        partition: launch.partition,
        cpus: launch.cpus,
        memory: launch.memory,
        outputPath: `${plan.runDirectory}/${REMOTE_LAUNCH_LOG}`,
        runName: runRef,
        projectName: remoteProjectFolderName(launch.project)
      })
      if (!submitted.ok) {
        throw new Error(`SLURM on ${plan.server} refused the job: ${submitted.message}`)
      }
      jobId = submitted.jobId
      phase = 'queued'
    } else {
      const started = await ops.exec(buildDetachedStartCommand(plan.runDirectory), 30_000)
      const parsed = started.ok ? Number(started.stdout.trim().split(/\s+/).pop()) : Number.NaN
      if (!started.ok || !Number.isInteger(parsed) || parsed <= 0) {
        throw new Error(
          `Could not start the Run on ${plan.server}: ${started.ok ? 'no process id came back' : started.message}`
        )
      }
      pid = parsed
    }

    const now = deps.now().toISOString()
    await updateHomeRunManifest(deps.home.ops, files.manifest, (manifest) => ({
      ...manifest,
      execution: {
        state: 'running',
        reportedBy: 'manifest',
        observedAt: now,
        exitCode: null,
        source: 'aster-remote',
        evidence: 'reported'
      },
      remote: { ...recordOf(manifest.remote), phase, jobId, pid, syncedAt: now, error: null }
    }))
    await options.register({
      homeTargetId: deps.home.targetId,
      project: launch.project,
      recordRoot: root,
      experiment: launch.experiment,
      runId: launch.runId,
      server: plan.server,
      targetId: target.id,
      runDirectory: plan.runDirectory,
      projectRoot: plan.projectRoot,
      launcher: plan.launcher,
      jobId,
      pid,
      metricsOffset: 0,
      logOffset: 0,
      startedAt,
      goneCount: 0,
      settleCount: 0,
      lastError: null
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await markHomeRunFailed(deps, files.manifest, message).catch(() => undefined)
    throw error
  } finally {
    await removeHomeStage(deps, launch.stageDirectory)
  }
}
