import { closeSync, mkdirSync, openSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { spawnProcess } from '@orca/process-host'
import type { GraphNode } from '../../../research-harness/research-graph-schema.mjs'
import { graphPaths } from '../../../research-harness/research-graph-records.mjs'
import { runPaths } from '../../../research-harness/research-layout.mjs'
import type { GraphRunCheck, GraphRunCheckInput, GraphRunLaunch } from './research-graph-advance'

// Run nodes go through the harness's own `run exec`, so every Run rule applies (registration,
// metrics, digest, the agent rules backstop). A local Run is a detached `run exec` the host does
// not wait on; its Run record says when it ends. A node with `server` uses `run exec --on`, which
// returns at once: launched there, or waiting on the person's placement card.

const REMOTE_LAUNCH_TIMEOUT_MS = 3 * 60_000
const LOG_TAIL_BYTES = 2_000

export type GraphRunLauncherOptions = {
  /** The harness CLI this host ships (`cli.mjs`), or null when it has none. */
  harnessCli: () => string | null
  /** The environment a `run exec` child gets: Node mode under Electron, the app's CLI on PATH. */
  childEnv: () => NodeJS.ProcessEnv
}

function launchLogPath(project: string, graphId: string, nodeId: string): string {
  return path.join(graphPaths(project, graphId).handoffs, `${nodeId}.launch.log`)
}

function shellArgs(command: string): string[] {
  return process.platform === 'win32'
    ? ['cmd.exe', '/d', '/s', '/c', command]
    : ['/bin/sh', '-c', command]
}

async function tail(file: string): Promise<string> {
  const text = await readFile(file, 'utf8').catch(() => '')
  return text.slice(-LOG_TAIL_BYTES).trim().split('\n').slice(-3).join(' | ')
}

function alive(pid: number | null): boolean {
  if (!pid) {
    return false
  }
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // Why EPERM counts: the process exists, it is only someone else's.
    return error instanceof Error && 'code' in error && error.code === 'EPERM'
  }
}

function runExecArgs(
  cli: string,
  project: string,
  graphId: string,
  node: GraphNode,
  runId: string
): string[] {
  const spec = node.run!
  return [
    cli,
    'run',
    'exec',
    '--project',
    project,
    '--experiment',
    spec.experiment,
    '--id',
    runId,
    '--name',
    spec.name ?? `${graphId} · ${node.id}`,
    ...(spec.cwd ? ['--cwd', path.join(project, spec.cwd)] : []),
    ...(node.server
      ? ['--on', node.server, '--gpus', String(node.gpu), '--time', spec.time ?? '1h', '--json']
      : []),
    '--',
    ...shellArgs(spec.command)
  ]
}

async function launchRemote(
  args: string[],
  options: GraphRunLauncherOptions,
  project: string
): Promise<GraphRunLaunch> {
  const child = spawnProcess({
    program: process.execPath,
    args,
    cwd: project,
    env: options.childEnv(),
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let out = ''
  let err = ''
  child.stdout?.on('data', (chunk) => (out += String(chunk)))
  child.stderr?.on('data', (chunk) => (err += String(chunk)))
  const code = await new Promise<number | null>((resolve) => {
    const timer = setTimeout(() => child.kill('SIGTERM'), REMOTE_LAUNCH_TIMEOUT_MS)
    child.on('error', () => resolve(null))
    child.on('close', (exitCode) => {
      clearTimeout(timer)
      resolve(exitCode)
    })
  })
  let body: {
    ok?: boolean
    remote?: { status?: string; proposal?: string; ref?: string }
    error?: { message?: string }
  } | null = null
  try {
    body = JSON.parse(out.trim().split('\n').at(-1) ?? '')
  } catch {
    body = null
  }
  if (body?.ok && body.remote?.status === 'awaiting-decision') {
    return { state: 'awaiting', detail: `placement card ${body.remote.proposal ?? ''}`.trim() }
  }
  if (body?.ok && body.remote?.status === 'launched') {
    return { state: 'launched', pid: null, ...(body.remote.ref ? { ref: body.remote.ref } : {}) }
  }
  return {
    state: 'failed',
    reason: (
      body?.error?.message ??
      (err.trim().split('\n').at(-1) || `run exec --on exited ${code}`)
    ).slice(0, 300)
  }
}

export function createGraphRunLauncher(options: GraphRunLauncherOptions): {
  launchRun: (input: {
    project: string
    graphId: string
    node: GraphNode
    runId: string
  }) => Promise<GraphRunLaunch>
  checkRun: (input: GraphRunCheckInput) => Promise<GraphRunCheck>
} {
  async function launchRun({
    project,
    graphId,
    node,
    runId
  }: {
    project: string
    graphId: string
    node: GraphNode
    runId: string
  }): Promise<GraphRunLaunch> {
    const cli = options.harnessCli()
    if (!cli || !node.run) {
      return {
        state: 'failed',
        reason: cli ? 'the node has no run command' : 'this host has no research harness'
      }
    }
    const args = runExecArgs(cli, project, graphId, node, runId)
    if (node.server) {
      return launchRemote(args, options, project)
    }
    const logFile = launchLogPath(project, graphId, node.id)
    mkdirSync(path.dirname(logFile), { recursive: true })
    const fd = openSync(logFile, 'a')
    try {
      const child = spawnProcess({
        program: process.execPath,
        args,
        cwd: project,
        env: options.childEnv(),
        detached: true,
        stdio: ['ignore', fd, fd]
      })
      child.on('error', () => undefined)
      child.unref()
      return { state: 'launched', pid: child.pid ?? null }
    } finally {
      closeSync(fd)
    }
  }

  async function checkRun({
    project,
    graphId,
    nodeId,
    ref,
    pid
  }: GraphRunCheckInput): Promise<GraphRunCheck> {
    const slash = ref.indexOf('/')
    const paths = runPaths(project, ref.slice(0, slash), ref.slice(slash + 1))
    let manifest: { execution?: { state?: string; exitCode?: number | null } } | null = null
    try {
      manifest = JSON.parse(await readFile(paths.manifest, 'utf8'))
    } catch {
      manifest = null
    }
    if (!manifest) {
      if (pid && !alive(pid)) {
        const why = await tail(launchLogPath(project, graphId, nodeId))
        return {
          state: 'failed',
          progressAt: null,
          reason:
            `launch_failed: run exec ended before recording the Run${why ? `: ${why}` : ''}`.slice(
              0,
              200
            )
        }
      }
      return { state: 'missing', progressAt: null, reason: null }
    }
    const execution = manifest.execution ?? {}
    if (
      execution.state === 'succeeded' ||
      execution.state === 'failed' ||
      execution.state === 'cancelled'
    ) {
      const exit =
        execution.exitCode === null || execution.exitCode === undefined
          ? ''
          : ` (exit ${execution.exitCode})`
      return {
        state: execution.state,
        progressAt: null,
        reason:
          execution.state === 'succeeded'
            ? null
            : `Run ${ref} ${execution.state}${exit}: ${await tail(paths.log)}`.slice(0, 200)
      }
    }
    const touched = await Promise.all(
      [paths.log, paths.metrics].map((file) =>
        stat(file).then(
          (details) => details.mtimeMs,
          () => 0
        )
      )
    )
    const latest = Math.max(...touched)
    return {
      state: 'running',
      progressAt: latest ? new Date(latest).toISOString() : null,
      reason: null
    }
  }

  return { launchRun, checkRun }
}
