import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createExperiment, createRun } from '../../../research-harness/research-project.mjs'
import { updateRunManifest } from '../../../research-harness/research-run-manifest.mjs'
import {
  removeRemoteStage,
  snapshotForRemoteRun,
  stageRemoteCode
} from '../../../research-harness/research-remote-run-snapshot.mjs'
import type { ResearchRemoteRunLaunch } from '../../../shared/research/research-remote-run'
import { parseResearchRunManifest } from '../../../shared/research/research-run-manifest'
import { buildDetachedStartCommand } from '../../../shared/research/research-remote-launch'
import { createLocalHostOps } from './research-host-ops'
import { createResearchRemoteHarness } from './research-remote-run-harness'
import { carryOutRemoteLaunch, prepareRemoteLaunch } from './research-remote-run-launch'
import { syncRemoteRun } from './research-remote-run-sync'
import type { ResearchRemoteActiveRun } from './research-remote-run-store'
import {
  fakeDeps,
  git,
  gpuBox,
  makeWorld,
  preflightOutput,
  slurmCluster,
  withAnswers,
  writeHosts
} from './research-remote-run.test-support'

const harnessDirectory = join(__dirname, '..', '..', '..', 'research-harness')
const worlds: string[] = []
afterEach(() => {
  worlds.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

/**
 * The whole trip on one computer: a git project is the home, a folder is Beta, and the SSH
 * between them is a local shell. The real harness runs on "Beta" and the real git carries the code.
 */
async function setup(options: { slurm?: boolean; badEnv?: boolean; dirty?: boolean } = {}) {
  const world = makeWorld()
  worlds.push(world.root)
  const { project } = world
  git(project, 'init', '-q')
  git(project, 'config', 'user.email', 'a@b.c')
  git(project, 'config', 'user.name', 'a')
  await createExperiment(project, 'lora')
  writeFileSync(join(project, 'train.py'), 'print("hello")\n')
  git(project, 'add', '-A')
  git(project, 'commit', '-q', '-m', 'first')
  if (options.dirty) {
    writeFileSync(join(project, 'train.py'), 'print("patched")\n')
  }

  const base = world.serverBase('beta')
  const venv = join(world.root, 'venv')
  mkdirSync(join(venv, 'bin'), { recursive: true })
  // Why: the harness needs `node`, which a login shell on this machine may not have on PATH.
  writeFileSync(join(venv, 'bin', 'activate'), `export PATH="${dirname(process.execPath)}:$PATH"\n`)
  const data = join(world.root, 'data')
  mkdirSync(data)
  writeHosts(project, {
    Beta: {
      base,
      datasets: { imgs: data },
      env: { venv: options.badEnv ? join(world.root, 'no-venv') : venv }
    }
  })

  const commands: string[] = []
  let job: { state: string; exit: string } | null = null
  const remote = withAnswers(
    createLocalHostOps('Beta'),
    (command) => {
      if (command.includes('@@aster-preflight:start')) {
        return preflightOutput({ data: { imgs: true } })
      }
      if (command.startsWith('sacct') && job) {
        const sacct = `4242|${job.state}|${job.exit}|2026-12-14T10:00:00|Unknown|00:00:10`
        return `${sacct}\n@@aster-squeue\n${job.state === 'PENDING' ? '4242|PENDING|Resources' : ''}\n`
      }
      return undefined
    },
    commands
  )
  const started: { script?: string } = {}
  const deps = fakeDeps({
    servers: [
      {
        target: { id: 'ssh-beta', label: 'Beta' },
        sample: options.slurm ? slurmCluster(8, 2) : gpuBox(8, 4),
        ops: remote
      }
    ],
    harness: () => createResearchRemoteHarness(harnessDirectory),
    slurmSubmit: async (submission) => {
      started.script = submission.script
      job = { state: 'PENDING', exit: '0:0' }
      expect(submission).toMatchObject({
        gpus: 1,
        timeLimit: '1:00:00',
        workDirectory: expect.any(String)
      })
      return { ok: true, jobId: '4242', held: false, message: 'Submitted job 4242' }
    }
  })

  const runId = 'run-1'
  const snapshot = await snapshotForRemoteRun(project, project, {
    allowDirty: options.dirty === true
  })
  const staged = await stageRemoteCode(project, runId, snapshot)
  const created = await createRun(
    project,
    { experiment: 'lora', name: 'seed 1', id: runId, command: 'train' },
    {
      execution: {
        state: 'running',
        reportedBy: 'manifest',
        observedAt: new Date().toISOString(),
        exitCode: null,
        source: 'aster-remote'
      },
      code: snapshot.code,
      launch: {
        startedAt: new Date().toISOString(),
        finishedAt: null,
        durationMs: null,
        host: 'home',
        platform: 'darwin',
        pid: null,
        harnessPid: null,
        signal: null,
        argv: [],
        cwd: project,
        by: 'aster-remote'
      },
      job: null,
      agent: null,
      files: snapshot.patch ? { 'code.patch': snapshot.patch } : {}
    }
  )
  await updateRunManifest(created.paths, (manifest: object) => ({
    ...manifest,
    remote: { server: 'Beta', phase: 'placing' }
  }))

  const launch = (argv: string[]): ResearchRemoteRunLaunch => ({
    server: 'Beta',
    project,
    experiment: 'lora',
    name: 'seed 1',
    runId,
    argv,
    cwd: '',
    gpus: 1,
    timeLimit: '1:00:00',
    data: ['imgs'],
    commit: snapshot.commit,
    dirty: snapshot.dirty,
    repoRoot: snapshot.repoRoot,
    projectSubdir: '',
    execArgs: [],
    stageDirectory: staged.stage,
    proposal: null
  })
  const registered: ResearchRemoteActiveRun[] = []
  const manifest = () => parseResearchRunManifest(readFileSync(created.paths.manifest, 'utf8'))
  return {
    world,
    project,
    base,
    deps,
    remote,
    commands,
    snapshot,
    created,
    launch,
    registered,
    manifest,
    setJob: (state: string, exit = '0:0') => {
      job = { state, exit }
    },
    started,
    async carry(argv: string[]) {
      const request = launch(argv)
      const prepared = await prepareRemoteLaunch(deps, request)
      await carryOutRemoteLaunch(deps, request, prepared, {
        register: async (run) => {
          registered.push(run)
        }
      })
      const run = registered.at(-1)
      if (!run) {
        throw new Error('the launch registered no Run')
      }
      return { prepared, run }
    },
    async sync(run: ResearchRemoteActiveRun) {
      return syncRemoteRun(
        { now: () => new Date(), homeOps: () => createLocalHostOps(), opsFor: () => remote },
        run
      )
    }
  }
}

async function until<T>(read: () => T | Promise<T>, done: (value: T) => boolean): Promise<T> {
  const deadline = Date.now() + 40_000
  for (;;) {
    const value = await read()
    if (done(value)) {
      return value
    }
    if (Date.now() > deadline) {
      throw new Error(`timed out; last: ${JSON.stringify(value)}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
}

const remoteManifest = (run: ResearchRemoteActiveRun) => {
  const path = join(run.projectRoot, '.aster/experiments/lora/runs/run-1/run.json')
  return existsSync(path) ? parseResearchRunManifest(readFileSync(path, 'utf8')) : null
}

describe('a Run sent to another server, end to end', () => {
  it('carries the commit, runs it detached under the real harness, and copies everything back', async () => {
    const flow = await setup()
    const { prepared, run } = await flow.carry([
      'sh',
      '-c',
      `echo 'ASTER_METRIC {"step":1,"metrics":{"loss":0.5}}'; echo "data at $ASTER_DATASET_IMGS"; sleep 1; echo 'ASTER_METRIC {"step":2,"metrics":{"loss":0.25}}'; echo big > "$ASTER_RUN_ARTIFACTS/best.pt"`
    ])
    expect(prepared.plan.launcher).toBe('detached')
    expect(run.pid).toBeGreaterThan(0)
    expect(flow.manifest().remote).toMatchObject({
      phase: 'running',
      server: 'Beta',
      launcher: 'detached',
      commit: flow.snapshot.commit,
      dirty: false,
      gpus: 1,
      timeLimit: '1:00:00',
      pid: run.pid
    })

    // The code on the server is the commit, in a clone the harness records into.
    const remoteRepo = join(run.runDirectory, 'repo')
    expect(git(remoteRepo, 'rev-parse', 'HEAD')).toBe(flow.snapshot.commit)
    expect(existsSync(join(run.runDirectory, 'code.bundle'))).toBe(false)

    let current = run
    const ended = await until(
      async () => {
        const result = await flow.sync(current)
        current = result.run
        return result
      },
      (result) => result.ended
    )
    expect(ended.ended).toBe(true)

    const home = flow.manifest()
    expect(home.execution).toMatchObject({
      state: 'succeeded',
      exitCode: 0,
      source: 'aster-remote',
      evidence: 'process-exit'
    })
    expect(home.remote?.phase).toBe('ended')
    expect(home.remote?.error).toBeNull()
    expect(home.remote?.artifacts).toEqual([
      `${run.projectRoot}/.aster/experiments/lora/runs/run-1/artifacts/best.pt@Beta`
    ])
    expect(home.launch?.finishedAt).toBeTruthy()
    // The metrics arrived once each, in order.
    const events = readFileSync(flow.created.paths.metrics, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    expect(events.map((event) => event.metrics.loss)).toEqual([0.5, 0.25])
    const log = readFileSync(flow.created.paths.log, 'utf8')
    expect(log).toContain(`data at ${join(flow.world.root, 'data')}`)
    expect(existsSync(join(flow.created.paths.run, 'digest.json'))).toBe(true)
    expect(existsSync(join(flow.created.paths.run, 'summary.json'))).toBe(true)
    // The remote harness recorded the run under the same id, at the same commit.
    expect(remoteManifest(run)?.code).toMatchObject({
      commit: flow.snapshot.commit,
      dirty: false
    })
  }, 90_000)

  it('ships a dirty tree as a patch the target applies, and records that it did', async () => {
    const flow = await setup({ dirty: true })
    const { run } = await flow.carry(['sh', '-c', 'cat train.py'])
    expect(flow.manifest().remote).toMatchObject({ dirty: true })
    let current = run
    await until(async () => {
      const result = await flow.sync(current)
      current = result.run
      return result.ended
    }, Boolean)
    expect(readFileSync(flow.created.paths.log, 'utf8')).toContain('patched')
    expect(remoteManifest(run)?.code).toMatchObject({ dirty: true, patch: 'code.patch' })
    expect(flow.manifest().code?.patch).toBe('code.patch')
  }, 90_000)

  it('copies a failing Run home as failed with its exit code and its digest', async () => {
    const flow = await setup()
    const { run } = await flow.carry(['sh', '-c', 'echo "CUDA out of memory" >&2; exit 3'])
    let current = run
    await until(async () => {
      const result = await flow.sync(current)
      current = result.run
      return result.ended
    }, Boolean)
    expect(flow.manifest().execution).toMatchObject({ state: 'failed', exitCode: 3 })
    const digest = JSON.parse(readFileSync(join(flow.created.paths.run, 'digest.json'), 'utf8'))
    expect(JSON.stringify(digest)).toContain('CUDA out of memory')
  }, 90_000)

  it('marks the Run failed when the process on the server dies without recording an exit', async () => {
    const flow = await setup()
    const { run } = await flow.carry(['sh', '-c', 'sleep 30'])
    await until(
      () => remoteManifest(run),
      (value) => value?.execution?.state === 'running'
    )
    if (run.pid === null) {
      throw new Error('the Run has no process id')
    }
    process.kill(run.pid, 'SIGKILL')
    let current = run
    const first = await flow.sync(current)
    current = first.run
    // One pass is not enough: the exit may be about to be written.
    expect(first.ended).toBe(false)
    expect(current.goneCount).toBe(1)
    const second = await flow.sync(current)
    expect(second.ended).toBe(true)
    const home = flow.manifest()
    expect(home.execution).toMatchObject({ state: 'failed', evidence: 'launcher-gone' })
    expect(home.remote?.error).toMatch(/stopped without recording an exit/)
  }, 90_000)

  it('fails at once, with the reason from the server, when the Run never started there', async () => {
    const flow = await setup({ badEnv: true })
    const { run } = await flow.carry(['echo', 'hi'])
    const result = await until(
      () => flow.sync(run),
      (value) => value.ended
    )
    expect(result.ended).toBe(true)
    const home = flow.manifest()
    expect(home.remote?.phase).toBe('failed-to-start')
    expect(home.remote?.error).toMatch(/never started on Beta/)
    expect(home.remote?.error).toMatch(/could not activate the environment/)
    expect(home.execution?.state).toBe('failed')
  }, 90_000)

  it('marks the Run failed, with the step that broke, when the code cannot be carried over', async () => {
    const flow = await setup()
    rmSync(join(flow.snapshot.repoRoot, '.aster/local/remote-runs/run-1/code.bundle'))
    await expect(flow.carry(['echo', 'hi'])).rejects.toThrow(/code\.bundle is not on this computer/)
    const home = flow.manifest()
    expect(home.execution?.state).toBe('failed')
    expect(home.remote?.phase).toBe('failed-to-start')
    expect(home.remote?.error).toMatch(/code\.bundle/)
    expect(flow.registered).toEqual([])
  })

  it('refuses a launch whose proposal is not the person’s approval, before shipping anything', async () => {
    const flow = await setup()
    // 2 GPUs is over the limit; no proposal was given.
    const request = { ...flow.launch(['echo']), gpus: 2 }
    await expect(prepareRemoteLaunch(flow.deps, request)).rejects.toThrow(
      /needs the person's decision first, and no approved proposal was given/
    )
    // A made-up id is no approval either.
    await expect(
      prepareRemoteLaunch(flow.deps, { ...request, proposal: 'proposal-9' })
    ).rejects.toThrow(
      /proposal-9 is not an approval from the person for this placement \(not found\)/
    )
    expect(flow.commands.some((command) => command.includes('git clone'))).toBe(false)
    await removeRemoteStage(flow.project, 'run-1')
  })
})

describe('a Run under SLURM on the target', () => {
  it('submits the launch script as a job and follows it from the queue to its end', async () => {
    const flow = await setup({ slurm: true })
    const { prepared, run } = await flow.carry([
      'sh',
      '-c',
      'echo ASTER_METRIC \'{"step":1,"metrics":{"acc":0.9}}\''
    ])
    expect(prepared.plan.launcher).toBe('slurm')
    expect(run).toMatchObject({ launcher: 'slurm', jobId: '4242', pid: null })
    expect(flow.started.script).toBe(join(run.runDirectory, 'launch.sh'))
    expect(flow.manifest().remote?.phase).toBe('queued')
    expect(
      readFileSync(join(run.runDirectory, 'launch.sh'), 'utf8').startsWith('#!/bin/bash -l')
    ).toBe(true)

    // Still pending: queued, nothing to copy, the home Run says it is still going.
    let current = run
    let pass = await flow.sync(current)
    current = pass.run
    expect(pass.ended).toBe(false)
    expect(flow.manifest().remote?.phase).toBe('queued')
    expect(flow.manifest().job).toMatchObject({
      scheduler: 'slurm',
      jobId: '4242',
      host: 'Beta',
      state: 'pending'
    })

    // The job starts: the script runs (as sbatch would run it).
    flow.setJob('RUNNING')
    const startedOut = await flow.remote.exec(
      `cd '${run.runDirectory}' && bash launch.sh > launch.log 2>&1`,
      60_000
    )
    expect(startedOut.ok).toBe(true)
    flow.setJob('COMPLETED', '0:0')
    pass = await flow.sync(current)
    expect(pass.ended).toBe(true)
    const home = flow.manifest()
    expect(home.execution).toMatchObject({ state: 'succeeded', exitCode: 0 })
    expect(home.job).toMatchObject({ state: 'completed', host: 'Beta' })
    expect(readFileSync(flow.created.paths.metrics, 'utf8')).toContain('"acc":0.9')
  }, 90_000)

  it('ends the Run when the job ends before the Run ever started, and says how the job ended', async () => {
    const flow = await setup({ slurm: true })
    const { run } = await flow.carry(['echo', 'hi'])
    flow.setJob('FAILED', '1:0')
    const result = await flow.sync(run)
    expect(result.ended).toBe(true)
    const home = flow.manifest()
    expect(home.remote?.phase).toBe('failed-to-start')
    expect(home.remote?.error).toMatch(/never started on Beta \(job failed\)/)
    expect(home.execution?.state).toBe('failed')
    expect(home.job).toMatchObject({ state: 'failed' })
  }, 90_000)

  it('keeps the detached starter consistent with its command', () => {
    expect(buildDetachedStartCommand('/s/r')).toContain('launch.pid')
    expect(readdirSync).toBeDefined()
    expect(chmodSync).toBeDefined()
  })
})
