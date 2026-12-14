import { quotePosixShell, quotePosixShellUnlessPlain } from '../shell-argument-quoting'
import { researchHostActivationLines, type ResearchHostEnv } from './research-remote-hosts'
import { REMOTE_RUN_DIRECTORY } from './research-remote-run'

/**
 * Shell the desktop runs on the target to carry a Run there and start it. Everything is a plain
 * POSIX command line built from values the request already checked; nothing here is read from an
 * agent as shell text except the Run's own argv, which is quoted word by word.
 */
const q = quotePosixShell
/** Words of a command stay readable when plain; anything else is quoted. */
const word = quotePosixShellUnlessPlain

/** Where the harness is installed on a server, by the content hash of its files. */
export function remoteHarnessDirectory(base: string, hash: string): string {
  return `${base.replace(/\/+$/, '')}/${REMOTE_RUN_DIRECTORY}/.harness/${hash}`
}

export const REMOTE_BUNDLE_FILE = 'code.bundle'
export const REMOTE_PATCH_FILE = 'code.patch'
export const REMOTE_LAUNCH_SCRIPT = 'launch.sh'
export const REMOTE_LAUNCH_LOG = 'launch.log'
export const REMOTE_LAUNCH_PID = 'launch.pid'
export const REMOTE_EXIT_CODE_FILE = 'exit.code'
export const REMOTE_REPOSITORY_FOLDER = 'repo'

/** `<run dir>/repo/<project subdir>`: the project folder inside the carried-over repository. */
export function remoteProjectRoot(runDirectory: string, projectSubdir: string): string {
  const subdir = projectSubdir.replace(/^\/+|\/+$/g, '')
  return subdir
    ? `${runDirectory}/${REMOTE_REPOSITORY_FOLDER}/${subdir}`
    : `${runDirectory}/${REMOTE_REPOSITORY_FOLDER}`
}

/** `ASTER_DATASET_IMAGENET` for dataset id `imagenet`. */
export function remoteDatasetVariable(id: string): string {
  return `ASTER_DATASET_${id.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`
}

/** Clones the bundle, checks out the commit, applies the patch of a dirty tree. */
export function buildRemoteCodeCommand(input: {
  runDirectory: string
  commit: string
  patch: boolean
}): string {
  const dir = q(input.runDirectory)
  const repo = REMOTE_REPOSITORY_FOLDER
  return [
    `cd ${dir}`,
    `rm -rf ${repo}`,
    `git clone -q ${REMOTE_BUNDLE_FILE} ${repo}`,
    `git -C ${repo} checkout -q --detach ${q(input.commit)}`,
    ...(input.patch ? [`git -C ${repo} apply --whitespace=nowarn ../${REMOTE_PATCH_FILE}`] : []),
    `rm -f ${REMOTE_BUNDLE_FILE}`,
    `git -C ${repo} rev-parse HEAD`
  ].join(' && ')
}

/** Creates the project's records on the target so the harness has an Experiment to record into. */
export function buildRemoteProjectCommand(input: {
  harnessCli: string
  projectRoot: string
  experiment: string
  /** The Node that runs the harness; `node` on the PATH unless the target's runtime names its own. */
  node?: string
}): string {
  const node = `${input.node ? q(input.node) : 'node'} ${q(input.harnessCli)}`
  return [
    `${node} init --project ${q(input.projectRoot)} --json >/dev/null`,
    `${node} experiment --project ${q(input.projectRoot)} --name ${q(input.experiment)} --json >/dev/null`
  ].join(' && ')
}

/** The file the target runs: activate, set the data paths, and hand the command to `run exec`. */
export function buildRemoteLaunchScript(input: {
  runRef: string
  runDirectory: string
  server: string
  projectRoot: string
  /** Absolute folder the command starts in. */
  cwd: string
  harnessCli: string
  env: ResearchHostEnv
  datasets: readonly { id: string; path: string }[]
  runId: string
  experiment: string
  name: string
  execArgs: readonly string[]
  argv: readonly string[]
  /**
   * Set when the target's own runtime supervises the Run: the script then waits for the harness
   * and writes its exit code here, so the end is known even after that runtime restarts.
   */
  exitFile?: string
  node?: string
}): string {
  const activation = researchHostActivationLines(input.env)
  const node = input.node ? q(input.node) : 'node'
  const runExec = [
    input.exitFile ? node : `exec ${node}`,
    q(input.harnessCli),
    'run exec',
    `--project ${q(input.projectRoot)}`,
    `--experiment ${q(input.experiment)}`,
    `--name ${q(input.name)}`,
    `--id ${q(input.runId)}`,
    `--cwd ${q(input.cwd)}`,
    ...input.execArgs.map(word),
    '--',
    ...input.argv.map(word)
  ].join(' ')
  return [
    '#!/bin/bash -l',
    `# Written by Aster to run ${input.runRef} on ${input.server}. It is replaced on every launch.`,
    `echo $$ > ${q(`${input.runDirectory}/${REMOTE_LAUNCH_PID}`)}`,
    `cd ${q(input.cwd)} || exit 1`,
    ...(activation.length
      ? [
          `{ ${activation.join('; ')}; } || { echo '[aster] could not activate the environment' >&2; exit 97; }`
        ]
      : []),
    `export ASTER_REMOTE_SERVER=${q(input.server)}`,
    `export ASTER_REMOTE_RUN=${q(input.runRef)}`,
    ...input.datasets.map(
      (dataset) => `export ${remoteDatasetVariable(dataset.id)}=${q(dataset.path)}`
    ),
    ...(input.exitFile
      ? [
          // Why a handler, not an ignore: children reset handlers, and the harness must get TERM.
          "trap ':' TERM INT HUP",
          runExec,
          'code=$?',
          `echo "$code" > ${q(input.exitFile)}`,
          'exit "$code"'
        ]
      : [runExec]),
    ''
  ].join('\n')
}

/**
 * Starts the script detached from the SSH session and prints its pid. The script writes its own
 * pid first (`exec` keeps it for the harness), so the number is right whether or not `setsid`
 * had to fork; a slow login shell is waited for.
 */
export function buildDetachedStartCommand(runDirectory: string): string {
  const dir = q(runDirectory)
  return [
    `cd ${dir}`,
    `rm -f ${REMOTE_LAUNCH_PID}`,
    `if command -v setsid >/dev/null 2>&1; then S=setsid; else S=; fi`,
    `nohup $S bash ${REMOTE_LAUNCH_SCRIPT} > ${REMOTE_LAUNCH_LOG} 2>&1 < /dev/null &`,
    `i=0; while [ ! -s ${REMOTE_LAUNCH_PID} ] && [ $i -lt 150 ]; do sleep 0.2; i=$((i+1)); done`,
    `cat ${REMOTE_LAUNCH_PID} 2>/dev/null`
  ].join('\n')
}

/** `alive` or `dead` for a pid this user started. */
export function buildPidProbeCommand(pid: number): string {
  return `if kill -0 ${Math.trunc(pid)} 2>/dev/null; then echo alive; else echo dead; fi`
}

/** The artifacts the Run left on the target, as absolute paths. */
export function buildArtifactListCommand(artifactsDirectory: string, limit: number): string {
  return `if [ -d ${q(artifactsDirectory)} ]; then find ${q(artifactsDirectory)} -type f 2>/dev/null | head -n ${limit}; fi`
}
