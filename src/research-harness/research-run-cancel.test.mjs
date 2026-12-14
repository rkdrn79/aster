import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createExperiment, createRun } from './research-project.mjs'
import { cancelRun, runCancelText } from './research-run-cancel.mjs'
import { updateRunManifest } from './research-run-manifest.mjs'

const cli = path.join(import.meta.dirname, 'cli.mjs')
const now = () => new Date().toISOString()

async function withProject(task) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-cancel-')))
  const project = path.join(root, 'proj')
  await mkdir(project)
  await createExperiment(project, 'lora')
  const before = { PATH: process.env.PATH, ORCA_CLI_COMMAND: process.env.ORCA_CLI_COMMAND }
  try {
    await task({ root, project })
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
    await rm(root, { recursive: true, force: true })
  }
}

async function makeRun(project, id, { state = 'running', launch = null, job = null, remote } = {}) {
  const created = await createRun(
    project,
    { experiment: 'lora', name: id, id, command: 'python train.py' },
    {
      execution: {
        state,
        reportedBy: 'manifest',
        observedAt: now(),
        exitCode: null,
        source: 'aster-harness'
      },
      launch,
      job
    }
  )
  if (remote) {
    await updateRunManifest(created.paths, (manifest) => ({ ...manifest, remote }))
  }
  return created
}

const harnessLaunch = (overrides) => ({
  startedAt: now(),
  finishedAt: null,
  durationMs: null,
  host: os.hostname(),
  platform: process.platform,
  pid: null,
  harnessPid: null,
  signal: null,
  argv: ['python', 'train.py'],
  cwd: os.tmpdir(),
  by: 'aster-harness',
  ...overrides
})

const slurmJob = (overrides) => ({
  scheduler: 'slurm',
  jobId: '4242',
  host: 'alpha',
  state: 'running',
  observedAt: now(),
  ...overrides
})

async function script(root, name, body) {
  const bin = path.join(root, 'bin')
  await mkdir(bin, { recursive: true })
  const file = path.join(bin, name)
  await writeFile(file, `#!/bin/sh\n${body}\n`)
  await chmod(file, 0o755)
  return bin
}

/** A process whose command line looks like `cli.mjs run exec ...`, or does not. */
function sleeper(...argv) {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', '--', ...argv], {
    stdio: 'ignore'
  })
  const exited = new Promise((resolve) => child.on('exit', (code, signal) => resolve(signal)))
  return { child, exited }
}

function stillRunning(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function readManifest(created) {
  return JSON.parse(await readFile(created.paths.manifest, 'utf8'))
}

test('a Run that already ended says so and changes nothing', async () => {
  await withProject(async ({ project }) => {
    const created = await makeRun(project, 'done', { state: 'succeeded' })
    const { cancel } = await cancelRun(project, 'lora/done')
    assert.equal(cancel.state, 'already-ended')
    assert.equal(cancel.ended, 'succeeded')
    assert.equal((await readManifest(created)).execution.state, 'succeeded')
    assert.match(
      runCancelText({ cancel }),
      /lora\/done has already ended \(succeeded\); nothing to cancel/u
    )
  })
})

test('a Run under SLURM is scancelled for this user, with no shell involved', async () => {
  await withProject(async ({ root, project }) => {
    await makeRun(project, 'job', { launch: harnessLaunch({ host: 'node07' }), job: slurmJob() })
    const log = path.join(root, 'scancel.log')
    const bin = await script(root, 'scancel', `echo "$@" > '${log}'`)
    process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`
    const { cancel } = await cancelRun(project, 'lora/job')
    assert.deepEqual(
      { state: cancel.state, how: cancel.how, jobId: cancel.jobId },
      { state: 'cancelling', how: 'scancel', jobId: '4242' }
    )
    assert.equal((await readFile(log, 'utf8')).trim(), `--user=${os.userInfo().username} 4242`)
    assert.match(
      runCancelText({ cancel }),
      /^\[aster\] Cancelling lora\/job \(scancel on SLURM job 4242\)\. The Run ends as cancelled once it stops; a watch on it fires then\.$/u
    )
  })
})

test('SLURM not knowing the job, or the job being over, leaves the record for run finish', async () => {
  await withProject(async ({ root, project }) => {
    await makeRun(project, 'gone', { job: slurmJob({ jobId: '77' }) })
    await makeRun(project, 'over', { job: slurmJob({ jobId: '78', state: 'timeout' }) })
    const bin = await script(
      root,
      'scancel',
      `echo "$@" >> '${path.join(root, 'calls.log')}'\necho 'scancel: error: Invalid job id 77' >&2\nexit 1`
    )
    process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`
    const gone = (await cancelRun(project, 'lora/gone')).cancel
    assert.equal(gone.state, 'not-found')
    assert.match(gone.hint, /run finish --run lora\/gone --status cancelled/u)
    const over = (await cancelRun(project, 'lora/over')).cancel
    assert.equal(over.state, 'not-found')
    assert.match(over.hint, /already timeout/u)
    assert.equal(
      (await readFile(path.join(root, 'calls.log'), 'utf8')).trim().split('\n').length,
      1
    )
  })
})

test('no scancel on this host is said plainly', async () => {
  await withProject(async ({ root, project }) => {
    await makeRun(project, 'job', { job: slurmJob() })
    const empty = path.join(root, 'empty')
    await mkdir(empty)
    process.env.PATH = empty
    await assert.rejects(
      cancelRun(project, 'lora/job'),
      (error) =>
        error.code === 'cancel_no_scancel' && /cancel it from the cluster/u.test(error.message)
    )
  })
})

test('the harness of this Run gets SIGTERM and records its own end', async () => {
  await withProject(async ({ project }) => {
    const { child, exited } = sleeper('run', 'exec', '--id', 'mine', '--experiment', 'lora')
    try {
      await makeRun(project, 'mine', { launch: harnessLaunch({ harnessPid: child.pid }) })
      const { cancel } = await cancelRun(project, 'lora/mine')
      assert.deepEqual(
        { state: cancel.state, how: cancel.how, pid: cancel.pid },
        { state: 'cancelling', how: 'signal', pid: child.pid }
      )
      assert.equal(await exited, 'SIGTERM')
      assert.match(
        runCancelText({ cancel }),
        /\(SIGTERM to process \d+\)\. The Run ends as cancelled/u
      )
    } finally {
      child.kill('SIGKILL')
    }
  })
})

test('a harness started without --id is found by its command, and a sibling Run is not', async () => {
  await withProject(async ({ project }) => {
    const { child, exited } = sleeper(
      'run',
      'exec',
      '--experiment',
      'lora',
      '--',
      'python',
      'train.py'
    )
    const other = sleeper('run', 'exec', '--id', 'mine-2', '--', 'python', 'eval.py')
    try {
      await makeRun(project, 'mine', { launch: harnessLaunch({ harnessPid: child.pid }) })
      await makeRun(project, 'mine-1', { launch: harnessLaunch({ harnessPid: other.child.pid }) })
      assert.equal((await cancelRun(project, 'lora/mine')).cancel.state, 'cancelling')
      assert.equal(await exited, 'SIGTERM')
      // `mine-1` points at a process that belongs to another Run, so it is left alone.
      assert.equal((await cancelRun(project, 'lora/mine-1')).cancel.state, 'not-found')
      assert.ok(stillRunning(other.child.pid))
    } finally {
      child.kill('SIGKILL')
      other.child.kill('SIGKILL')
    }
  })
})

test('a Run ID that is only the start of another Run ID does not match it', async () => {
  await withProject(async ({ project }) => {
    const { child } = sleeper('run', 'exec', '--id', 'mine-2', '--', 'python', 'eval.py')
    try {
      await makeRun(project, 'mine', { launch: harnessLaunch({ harnessPid: child.pid }) })
      assert.equal((await cancelRun(project, 'lora/mine')).cancel.state, 'not-found')
      assert.ok(stillRunning(child.pid))
    } finally {
      child.kill('SIGKILL')
    }
  })
})

test('a process that is not a run exec is never signalled, even at the recorded pid', async () => {
  await withProject(async ({ project }) => {
    const { child } = sleeper('something', 'else')
    try {
      await makeRun(project, 'reused', { launch: harnessLaunch({ harnessPid: child.pid }) })
      const { cancel } = await cancelRun(project, 'lora/reused')
      assert.equal(cancel.state, 'not-found')
      assert.match(cancel.hint, /No harness of lora\/reused is running here/u)
      assert.match(cancel.hint, /run finish --run lora\/reused --status cancelled/u)
      assert.ok(stillRunning(child.pid))
    } finally {
      child.kill('SIGKILL')
    }
  })
})

test('a harness that is gone, or never recorded, is not-found with the way to end the record', async () => {
  await withProject(async ({ project }) => {
    const { child, exited } = sleeper('run', 'exec', '--id', 'dead')
    child.kill('SIGKILL')
    await exited
    await makeRun(project, 'dead', { launch: harnessLaunch({ harnessPid: child.pid }) })
    await makeRun(project, 'bare', { launch: harnessLaunch({}) })
    assert.equal((await cancelRun(project, 'lora/dead')).cancel.state, 'not-found')
    const bare = (await cancelRun(project, 'lora/bare')).cancel
    assert.equal(bare.state, 'not-found')
    assert.match(
      runCancelText({ cancel: bare }),
      /^\[aster\] lora\/bare has no process recorded here/u
    )
  })
})

test('a Run that runs on another host is refused, never signalled from here', async () => {
  await withProject(async ({ project }) => {
    const { child } = sleeper('run', 'exec', '--id', 'far')
    try {
      await makeRun(project, 'far', {
        launch: harnessLaunch({ host: 'gpu-node-3', harnessPid: child.pid })
      })
      await assert.rejects(
        cancelRun(project, 'lora/far'),
        (error) =>
          error.code === 'cancel_other_host' &&
          error.message === 'This Run runs on gpu-node-3; cancel it there.'
      )
      assert.ok(stillRunning(child.pid))
    } finally {
      child.kill('SIGKILL')
    }
  })
})

/** A fake `aster` that records its arguments and the request, then answers from a file. */
async function fakeAster(root, reply) {
  const answer = path.join(root, 'answer.json')
  await writeFile(answer, `${JSON.stringify(reply)}\n`)
  const bin = await script(
    root,
    'fake-aster',
    `echo "$@" >> '${path.join(root, 'aster.log')}'\ncp "$5" '${path.join(root, 'request.json')}'\ncat '${answer}'`
  )
  process.env.ORCA_CLI_COMMAND = path.join(bin, 'fake-aster')
  return {
    calls: async () =>
      (await readFile(path.join(root, 'aster.log'), 'utf8').catch(() => ''))
        .split('\n')
        .filter(Boolean),
    request: async () => JSON.parse(await readFile(path.join(root, 'request.json'), 'utf8'))
  }
}

test('a Run nothing has taken yet ends here as cancelled, and nothing is asked of any server', async () => {
  await withProject(async ({ root, project }) => {
    const created = await makeRun(project, 'unsent', {
      launch: harnessLaunch({ by: 'aster-remote' }),
      remote: { server: 'Beta', phase: 'placing', commit: 'abc1234', dirty: false }
    })
    const aster = await fakeAster(root, { ok: true, result: {} })
    const { cancel } = await cancelRun(project, 'lora/unsent')
    assert.equal(cancel.state, 'cancelled')
    assert.deepEqual(await aster.calls(), [])
    const manifest = await readManifest(created)
    assert.equal(manifest.execution.state, 'cancelled')
    assert.equal(manifest.remote.phase, 'failed-to-start')
    assert.equal(manifest.remote.error, 'Cancelled before it was sent.')
    assert.ok(manifest.launch.finishedAt)
    assert.match(
      runCancelText({ cancel }),
      /^\[aster\] lora\/unsent was not sent to Beta yet; it is now cancelled\.$/u
    )
  })
})

test('a Run on another server is cancelled through the home orcad, with only its address', async () => {
  await withProject(async ({ root, project }) => {
    await makeRun(project, 'far', {
      launch: harnessLaunch({ by: 'aster-remote' }),
      remote: { server: 'Beta', phase: 'running', route: 'relay' }
    })
    const aster = await fakeAster(root, {
      ok: true,
      result: {
        run: 'lora/far',
        server: 'Beta',
        route: 'relay',
        state: 'cancelling',
        how: 'scancel'
      }
    })
    const { cancel } = await cancelRun(project, 'lora/far')
    assert.deepEqual(await aster.request(), { project, experiment: 'lora', runId: 'far' })
    const [call] = await aster.calls()
    assert.match(call, /^research remote-run cancel --request-file \S+ --json$/u)
    assert.deepEqual(
      { state: cancel.state, how: cancel.how, route: cancel.route, server: cancel.server },
      { state: 'cancelling', how: 'scancel', route: 'relay', server: 'Beta' }
    )
    assert.equal(
      runCancelText({ cancel }),
      '[aster] Cancelling lora/far on Beta through your relay (scancel). The Run ends as cancelled once it stops; a watch on it fires then.'
    )
    // The request file is a temporary one and is removed; the Run's own staging is not touched.
    const requestFile = call.split(' ')[3]
    await assert.rejects(readFile(requestFile))
    assert.deepEqual(await readdir(path.join(project, '.aster/local')).catch(() => []), [])
  })
})

test('a Run that went by the desktop says so, and the server may report it gone', async () => {
  await withProject(async ({ root, project }) => {
    await makeRun(project, 'far', {
      launch: harnessLaunch({ by: 'aster-remote' }),
      remote: { server: 'Beta', phase: 'queued' }
    })
    await fakeAster(root, {
      ok: true,
      result: { run: 'lora/far', server: 'Beta', route: 'desktop', state: 'not-found', how: null }
    })
    const { cancel } = await cancelRun(project, 'lora/far')
    assert.equal(cancel.state, 'not-found')
    assert.equal(cancel.route, 'desktop')
    assert.match(
      runCancelText({ cancel }),
      /Beta has no running job or process for it now\. If the record is stale/u
    )
  })
})

test('the home orcad refusing, or no aster command, is passed on in plain words', async () => {
  await withProject(async ({ root, project }) => {
    await makeRun(project, 'far', {
      launch: harnessLaunch({ by: 'aster-remote' }),
      remote: { server: 'Beta', phase: 'running' }
    })
    await fakeAster(root, {
      ok: false,
      error: { code: 'x', message: 'The mirror to Beta was revoked.' }
    })
    await assert.rejects(cancelRun(project, 'lora/far'), /The mirror to Beta was revoked\./u)
    process.env.ORCA_CLI_COMMAND = path.join(root, 'no-such-aster')
    await assert.rejects(
      cancelRun(project, 'lora/far'),
      (error) => error.code === 'remote_no_aster_cli'
    )
  })
})

function runCli(args, cwd) {
  const child = spawn(process.execPath, [cli, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => (stdout += chunk))
  child.stderr.on('data', (chunk) => (stderr += chunk))
  return new Promise((resolve) => child.on('close', (code) => resolve({ code, stdout, stderr })))
}

test('the command line: text and --json answers, exit 0, and --run is required', async () => {
  await withProject(async ({ project }) => {
    await makeRun(project, 'done', { state: 'failed' })
    const text = await runCli(['run', 'cancel', '--run', 'lora/done'], project)
    assert.equal(text.code, 0)
    assert.equal(
      text.stdout.trim(),
      '[aster] lora/done has already ended (failed); nothing to cancel.'
    )
    const json = await runCli(['run', 'cancel', '--run', 'done', '--json'], project)
    assert.equal(json.code, 0)
    assert.deepEqual(JSON.parse(json.stdout), {
      ok: true,
      cancel: {
        run: 'lora/done',
        server: null,
        route: null,
        state: 'already-ended',
        how: null,
        ended: 'failed'
      }
    })
    const missing = await runCli(['run', 'cancel'], project)
    assert.equal(missing.code, 1)
    assert.match(missing.stderr, /--run/u)
  })
})
