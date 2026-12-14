import { posix } from 'node:path'
import {
  buildRemoteCodeCommand,
  buildRemoteLaunchScript,
  buildRemoteProjectCommand,
  REMOTE_BUNDLE_FILE,
  REMOTE_EXIT_CODE_FILE,
  REMOTE_LAUNCH_LOG,
  REMOTE_LAUNCH_SCRIPT,
  REMOTE_PATCH_FILE,
  REMOTE_REPOSITORY_FOLDER,
  remoteProjectRoot
} from '../../../shared/research/research-remote-launch'
import {
  RESEARCH_MIRROR_EXEC_FLAGS,
  researchMirrorLaunchParamsSchema,
  researchMirrorRelativePathSchema,
  type ResearchMirrorLaunched,
  type ResearchMirrorLaunchSpec
} from '../../../shared/research/research-mirror'
import {
  buildSlurmSubmitCommand,
  parseSlurmSubmitOutput,
  researchSlurmJobRequestSchema
} from '../../../shared/research/research-slurm-actions'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import { assertResolvedInsideBase, existingRunDirectory } from './research-mirror-paths'
import {
  mirrorDatasets,
  mirrorLimitRefusals,
  requireTargetMirror,
  type ResearchMirrorTargetDeps,
  type TargetMirror
} from './research-mirror-target'

const FLAGS: ReadonlySet<string> = new Set(RESEARCH_MIRROR_EXEC_FLAGS)
const PATH_FLAGS: ReadonlySet<string> = new Set(['--config'])

/** `--flag value` pairs only, each flag one `run exec` takes, each path inside the repository. */
export function mirrorExecArgsRefusal(execArgs: readonly string[]): string | null {
  if (execArgs.length % 2 !== 0) {
    return 'The Run options came in an unexpected shape.'
  }
  for (let index = 0; index < execArgs.length; index += 2) {
    const flag = execArgs[index]
    const value = execArgs[index + 1]
    if (!FLAGS.has(flag)) {
      return `${flag} is not an option a mirror passes to run exec.`
    }
    if (PATH_FLAGS.has(flag) && !researchMirrorRelativePathSchema.safeParse(value).success) {
      return `${flag} ${value} must name a file inside the repository.`
    }
  }
  return null
}

/** Every path the Run will read or start in, checked after links inside its code are resolved. */
async function checkRunPaths(
  mirror: TargetMirror,
  input: { cwd: string; projectRoot: string; execArgs: readonly string[] }
): Promise<void> {
  await assertResolvedInsideBase(input.cwd, mirror.base)
  await assertResolvedInsideBase(input.projectRoot, mirror.base)
  for (let index = 0; index < input.execArgs.length; index += 2) {
    if (PATH_FLAGS.has(input.execArgs[index])) {
      const value = input.execArgs[index + 1]
      await assertResolvedInsideBase(posix.join(input.cwd, value), mirror.base)
      await assertResolvedInsideBase(posix.join(input.projectRoot, value), mirror.base)
    }
  }
}

function runCwd(runDirectory: string, cwd: string): string {
  const relative = cwd.replace(/^\/+|\/+$/g, '')
  const repository = `${runDirectory}/${REMOTE_REPOSITORY_FOLDER}`
  return relative ? `${repository}/${relative}` : repository
}

async function unpack(
  deps: ResearchMirrorTargetDeps,
  mirror: TargetMirror,
  runDirectory: string,
  spec: ResearchMirrorLaunchSpec
): Promise<void> {
  const server = mirror.target.label
  if ((await deps.ops.size(`${runDirectory}/${REMOTE_BUNDLE_FILE}`)) === null) {
    throw new ResearchRemoteRefusal(`Run ${spec.runId} has no code on ${server} yet.`)
  }
  if (spec.dirty && (await deps.ops.size(`${runDirectory}/${REMOTE_PATCH_FILE}`)) === null) {
    throw new ResearchRemoteRefusal(`Run ${spec.runId} has no patch on ${server} yet.`)
  }
  const cloned = await deps.ops.exec(
    buildRemoteCodeCommand({ runDirectory, commit: spec.commit, patch: spec.dirty }),
    180_000
  )
  if (!cloned.ok) {
    throw new Error(`Could not unpack the code on ${server}: ${cloned.message}`)
  }
  if (!cloned.stdout.trim().toLowerCase().startsWith(spec.commit.toLowerCase())) {
    throw new Error(
      `${server} checked out ${cloned.stdout.trim().slice(0, 12)}, not ${spec.commit.slice(0, 12)}.`
    )
  }
}

async function submit(
  deps: ResearchMirrorTargetDeps,
  input: { runDirectory: string; script: string; spec: ResearchMirrorLaunchSpec; server: string }
): Promise<string> {
  const { spec } = input
  const request = researchSlurmJobRequestSchema.parse({
    workDir: input.runDirectory,
    run: { kind: 'script', scriptPath: input.script },
    jobName: `aster-${spec.runId}`.slice(0, 128),
    partition: spec.partition,
    gpus: spec.gpus,
    cpusPerTask: spec.cpus,
    memory: spec.memory,
    timeLimit: spec.timeLimit
  })
  const result = await deps.ops.exec(
    buildSlurmSubmitCommand(request, false, {
      outputPath: `${input.runDirectory}/${REMOTE_LAUNCH_LOG}`
    }),
    60_000
  )
  const parsed = parseSlurmSubmitOutput(result.ok ? result.stdout : (result.output ?? ''), false)
  if (!result.ok || !parsed.ok || !parsed.jobId) {
    throw new Error(
      `SLURM on ${input.server} refused the job: ${result.ok ? parsed.message : result.message}`
    )
  }
  return parsed.jobId
}

/**
 * Starts a Run the home server has carried here: unpacks its code inside the mirror, records it
 * with this server's own harness, and starts it under SLURM or as a detached process this
 * runtime watches. The launch spec is data; the script that runs it is written here.
 */
export async function launchMirrorRunOnTarget(
  deps: ResearchMirrorTargetDeps,
  params: unknown,
  callerDeviceId: string | undefined
): Promise<ResearchMirrorLaunched> {
  const { mirrorId, spec } = researchMirrorLaunchParamsSchema.parse(params)
  const mirror = await requireTargetMirror(deps, mirrorId, callerDeviceId)
  const server = mirror.target.label
  const refusals = mirrorLimitRefusals(mirror, spec)
  const argsRefusal = mirrorExecArgsRefusal(spec.execArgs)
  if (argsRefusal) {
    refusals.push(argsRefusal)
  }
  if (refusals.length > 0) {
    throw new ResearchRemoteRefusal(refusals.join('\n'))
  }
  if (await deps.runs.find(mirror.id, spec.runId)) {
    throw new ResearchRemoteRefusal(`Run ${spec.runId} was already started on ${server}.`)
  }
  const harness = deps.harness()
  if (!harness) {
    throw new ResearchRemoteRefusal(`The Aster runtime on ${server} has no research harness.`)
  }
  const runDirectory = await existingRunDirectory(mirror, spec.runId)
  if (!runDirectory) {
    throw new ResearchRemoteRefusal(`Run ${spec.runId} has no code on ${server} yet.`)
  }
  await unpack(deps, mirror, runDirectory, spec)
  const projectRoot = remoteProjectRoot(runDirectory, spec.projectSubdir)
  const cwd = runCwd(runDirectory, spec.cwd)
  await checkRunPaths(mirror, { cwd, projectRoot, execArgs: spec.execArgs })

  const recorded = await deps.ops.exec(
    buildRemoteProjectCommand({
      harnessCli: harness.cli,
      node: harness.node,
      projectRoot,
      experiment: spec.experiment
    }),
    60_000
  )
  if (!recorded.ok) {
    throw new Error(`Could not set up the Run's records on ${server}: ${recorded.message}`)
  }
  const script = `${runDirectory}/${REMOTE_LAUNCH_SCRIPT}`
  await deps.ops.writeText(
    script,
    buildRemoteLaunchScript({
      runRef: `${spec.experiment}/${spec.runId}`,
      runDirectory,
      server,
      projectRoot,
      cwd,
      harnessCli: harness.cli,
      node: harness.node,
      env: mirror.env,
      datasets: mirrorDatasets(mirror, spec.data),
      runId: spec.runId,
      experiment: spec.experiment,
      name: spec.name,
      execArgs: spec.execArgs,
      argv: spec.argv,
      exitFile: `${runDirectory}/${REMOTE_EXIT_CODE_FILE}`
    })
  )

  const sample = await deps.sample()
  const launcher = sample.status === 'ok' && sample.slurm.status === 'ok' ? 'slurm' : 'detached'
  const startedAt = deps.now().toISOString()
  const base = {
    mirrorId: mirror.id,
    runId: spec.runId,
    experiment: spec.experiment,
    runDirectory,
    projectRoot,
    script,
    launcher,
    startedAt,
    exitCode: null,
    endedAt: null
  } as const
  if (launcher === 'slurm') {
    const jobId = await submit(deps, { runDirectory, script, spec, server })
    await deps.runs.put({ ...base, pid: null, jobId })
    return { runDirectory, projectRoot, launcher, jobId, pid: null }
  }
  // Why recorded before it starts: a runtime that dies mid-launch still knows the Run is here.
  await deps.runs.put({ ...base, pid: null, jobId: null })
  const pid = await deps.processes.start({
    script,
    cwd: runDirectory,
    log: `${runDirectory}/${REMOTE_LAUNCH_LOG}`,
    onExit: (code) => {
      void deps.runs
        .update(mirror.id, spec.runId, (current) => ({
          ...current,
          exitCode: current.exitCode ?? code,
          endedAt: current.endedAt ?? deps.now().toISOString()
        }))
        .catch(() => undefined)
    }
  })
  await deps.runs.update(mirror.id, spec.runId, (current) => ({ ...current, pid }))
  return { runDirectory, projectRoot, launcher, jobId: null, pid }
}
