import { execFile } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { HarnessError } from './research-harness-error.mjs'
import { callAster } from './research-remote-run-call.mjs'
import { REMOTE_RUN_REMOTE_SOURCE } from './research-remote-run.mjs'
import { routeText } from './research-remote-run-mirror.mjs'
import {
  processIsAlive,
  readRunManifest,
  resolveRunReference,
  updateRunManifest
} from './research-run-manifest.mjs'

/**
 * `run cancel`: stops a Run the way its record says it is running, so nobody kills or scancels by
 * hand. A Run on another server is asked of the home orcad (its relay or the desktop); a SLURM
 * job is scancelled; a harness on this host gets SIGTERM, and records `cancelled` itself.
 */
const ENDED_STATES = new Set(['succeeded', 'failed', 'cancelled'])
const TERMINAL_JOB_STATES = new Set([
  'completed',
  'failed',
  'cancelled',
  'timeout',
  'out_of_memory',
  'node_fail',
  'preempted'
])
const SLURM_JOB_ID = /^\d+(?:_\d+)?(?:\+\d+)?$/u
const COMMAND_TIMEOUT_MS = 20_000
const ENDS_LATER = 'The Run ends as cancelled once it stops; a watch on it fires then.'

function runCommand(file, args) {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout: COMMAND_TIMEOUT_MS, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => resolve({ error, stdout, stderr })
    )
  })
}

function finishHint(ref) {
  return `If the record is stale, end it with: run finish --run ${ref} --status cancelled`
}

/** A Run the desktop has not taken yet: nothing runs anywhere, so it ends here. */
async function endUnsentRun(paths) {
  let ended = false
  const now = new Date().toISOString()
  await updateRunManifest(paths, (manifest) => {
    if (manifest.remote?.phase !== 'placing') {
      return manifest
    }
    ended = true
    return {
      ...manifest,
      execution: {
        state: 'cancelled',
        reportedBy: 'manifest',
        observedAt: now,
        exitCode: null,
        source: REMOTE_RUN_REMOTE_SOURCE,
        evidence: 'cancelled-before-start'
      },
      launch: { ...manifest.launch, finishedAt: now },
      remote: {
        ...manifest.remote,
        phase: 'failed-to-start',
        error: 'Cancelled before it was sent.'
      }
    }
  })
  return ended
}

async function cancelOnOtherServer(project, run, manifest) {
  const { remote } = manifest
  if (remote.phase === 'placing' && (await endUnsentRun(run.paths))) {
    return {
      run: run.ref,
      server: remote.server,
      route: null,
      state: 'cancelled',
      how: null
    }
  }
  const folder = await mkdtemp(path.join(os.tmpdir(), 'aster-cancel-'))
  try {
    const file = path.join(folder, 'request.json')
    await writeFile(
      file,
      `${JSON.stringify({ project, experiment: run.experiment, runId: run.runId })}\n`
    )
    const answer = await callAster('cancel', file)
    if (!['cancelling', 'already-ended', 'not-found'].includes(answer?.state)) {
      throw new HarnessError(
        'remote_request_failed',
        'The server did not say whether it stopped the Run'
      )
    }
    return {
      run: run.ref,
      server: answer.server ?? remote.server,
      route: answer.route ?? remote.route ?? 'desktop',
      state: answer.state,
      how: answer.how ?? null,
      ...(answer.state === 'not-found'
        ? {
            hint: `${remote.server} has no running job or process for it now. ${finishHint(run.ref)}`
          }
        : {})
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

async function cancelSlurmJob(run, job) {
  if (TERMINAL_JOB_STATES.has(job.state)) {
    return {
      run: run.ref,
      server: null,
      route: null,
      how: null,
      state: 'not-found',
      hint: `SLURM job ${job.jobId} is already ${job.state.replaceAll('_', ' ')}. ${finishHint(run.ref)}`
    }
  }
  if (!SLURM_JOB_ID.test(job.jobId)) {
    throw new HarnessError('invalid_argument', `${run.ref} has no usable SLURM job ID`)
  }
  const user = os.userInfo().username
  const { error, stderr } = await runCommand('scancel', [`--user=${user}`, job.jobId])
  if (error?.code === 'ENOENT') {
    throw new HarnessError(
      'cancel_no_scancel',
      `scancel is not on this host's PATH, and ${run.ref} is SLURM job ${job.jobId}; cancel it from the cluster that runs it.`
    )
  }
  const base = { run: run.ref, server: null, route: null, how: 'scancel', jobId: job.jobId }
  if (error && /invalid job id/iu.test(stderr)) {
    return {
      ...base,
      state: 'not-found',
      how: null,
      hint: `SLURM has no job ${job.jobId} here. ${finishHint(run.ref)}`
    }
  }
  if (error) {
    throw new HarnessError(
      'cancel_failed',
      `scancel could not stop job ${job.jobId}: ${stderr.trim().split('\n').at(-1) || error.message}`
    )
  }
  return { ...base, state: 'cancelling' }
}

/** Whether `pid` is this Run's `run exec` and not an unrelated process that reused the number. */
async function isHarnessOf(pid, run, launch) {
  const { error, stdout } = await runCommand('ps', ['-o', 'args=', '-p', String(pid)])
  if (error?.code === 'ENOENT') {
    throw new HarnessError(
      'cancel_unverified',
      `Cannot check that process ${pid} is the harness of ${run.ref} (ps is not available), so it is left alone.`
    )
  }
  const args = stdout.trim()
  if (!/\brun exec\b/u.test(args)) {
    return false
  }
  // Why the command at the end: `run exec` takes it after `--`, and an auto-made Run ID is not in the arguments.
  const command = Array.isArray(launch.argv) ? launch.argv.join(' ') : ''
  const named = new RegExp(
    `(?<![\\w-])${run.runId.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![\\w-])`,
    'u'
  )
  return named.test(args) || (command !== '' && args.endsWith(command))
}

async function cancelHarnessProcess(run, manifest) {
  const { launch } = manifest
  const base = { run: run.ref, server: null, route: null, how: null }
  if (typeof launch?.host === 'string' && launch.host && launch.host !== os.hostname()) {
    throw new HarnessError('cancel_other_host', `This Run runs on ${launch.host}; cancel it there.`)
  }
  const pid = launch?.harnessPid
  if (!Number.isInteger(pid) || pid <= 0) {
    return {
      ...base,
      state: 'not-found',
      hint: `${run.ref} has no process recorded here to stop. ${finishHint(run.ref)}`
    }
  }
  if (!processIsAlive(pid) || !(await isHarnessOf(pid, run, launch))) {
    return {
      ...base,
      state: 'not-found',
      pid,
      hint: `No harness of ${run.ref} is running here (process ${pid} is gone). ${finishHint(run.ref)}`
    }
  }
  try {
    process.kill(pid, 'SIGTERM')
  } catch (error) {
    throw new HarnessError('cancel_failed', `Could not signal process ${pid}: ${error.message}`)
  }
  return { ...base, state: 'cancelling', how: 'signal', pid }
}

export async function cancelRun(projectPath, reference) {
  const project = await realpath(projectPath)
  const run = await resolveRunReference(project, reference)
  const manifest = await readRunManifest(run.paths)
  const ended = manifest.execution?.state
  if (ENDED_STATES.has(ended)) {
    return {
      cancel: {
        run: run.ref,
        server: manifest.remote?.server ?? null,
        route: null,
        state: 'already-ended',
        how: null,
        ended
      }
    }
  }
  if (manifest.remote?.server) {
    return { cancel: await cancelOnOtherServer(project, run, manifest) }
  }
  const job = manifest.job
  if (job?.scheduler === 'slurm' && job.jobId) {
    return { cancel: await cancelSlurmJob(run, job) }
  }
  return { cancel: await cancelHarnessProcess(run, manifest) }
}

function how(cancel) {
  if (cancel.how === 'scancel') {
    return cancel.jobId ? `scancel on SLURM job ${cancel.jobId}` : 'scancel'
  }
  return cancel.pid ? `SIGTERM to process ${cancel.pid}` : 'SIGTERM'
}

export function runCancelText({ cancel }) {
  const where = cancel.server ? ` on ${cancel.server}` : ''
  if (cancel.state === 'cancelling') {
    const via = cancel.route ? ` ${routeText(cancel.route)}` : ''
    const method = cancel.how ? ` (${how(cancel)})` : ''
    return `[aster] Cancelling ${cancel.run}${where}${via}${method}. ${ENDS_LATER}`
  }
  if (cancel.state === 'cancelled') {
    return `[aster] ${cancel.run} was not sent to ${cancel.server} yet; it is now cancelled.`
  }
  if (cancel.state === 'already-ended') {
    const finished = cancel.ended ? ` (${cancel.ended})` : ''
    return `[aster] ${cancel.run} has already ended${finished}; nothing to cancel.`
  }
  return `[aster] ${cancel.hint ?? `Nothing to stop for ${cancel.run}.`}`
}
