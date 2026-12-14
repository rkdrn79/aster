import '../../runtime/rpc/unused-default-rpc-methods.test-fixture'
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createExperiment, createRun } from '../../../research-harness/research-project.mjs'
import { updateRunManifest } from '../../../research-harness/research-run-manifest.mjs'
import {
  snapshotForRemoteRun,
  stageRemoteCode
} from '../../../research-harness/research-remote-run-snapshot.mjs'
import { RemoteRuntimeRequestConnection } from '../../../shared/remote-runtime-request-connection'
import type { ResearchMirrorTerms } from '../../../shared/research/research-mirror'
import type { ResearchRemoteRunLaunch } from '../../../shared/research/research-remote-run'
import { parseResearchRunManifest } from '../../../shared/research/research-run-manifest'
import { OrcadPhoneRelay } from '../../orcad/orcad-relay'
import { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { OrcaRuntimeRpcServer } from '../../runtime/runtime-rpc'
import { FakeRelay } from '../../runtime/rpc/fake-relay.test-fixture'
import { createResearchMirrorMethods } from '../../runtime/rpc/methods/research-mirror'
import { STATUS_METHODS } from '../../runtime/rpc/methods/status'
import { createLocalHostOps } from '../remote-run/research-host-ops'
import type { ResearchRemoteActiveRun } from '../remote-run/research-remote-run-store'
import {
  git,
  makeWorld,
  preflightOutput,
  sample,
  slurmCluster,
  withAnswers
} from '../remote-run/research-remote-run.test-support'
import {
  admitResearchMirror,
  adoptResearchMirror,
  revokeResearchMirror,
  type ResearchMirrorAdminDeps
} from './research-mirror-admin'
import { relayMirrorPeer, type HomeMirror } from './research-mirror-peer-client'
import {
  NOT_MIRRORED,
  routeThroughMirror,
  type ResearchMirrorRouteDeps
} from './research-mirror-route'
import { createResearchMirrorStore } from './research-mirror-store'
import {
  createResearchMirrorProcesses,
  createResearchMirrorTargetRuns
} from './research-mirror-supervisor'
import { endRevokedMirrorRun, syncMirrorRun } from './research-mirror-sync'
import type { ResearchMirrorTargetDeps } from './research-mirror-target'

const HARNESS_CLI = join(__dirname, '..', '..', '..', 'research-harness', 'cli.mjs')
const DESKTOP = { kind: 'desktop' } as const
const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) {
    await cleanup()
  }
})

/**
 * Two of the person's servers and their relay, on one computer, with no desktop anywhere:
 * A (home) has the project and the agent; B (target) runs its own RPC server behind the relay.
 * B's shell answers SLURM and the preflight like a cluster would; everything else is real: the
 * relay protocol, E2EE, git, the harness, and a detached process B watches.
 */
async function setup(options: { slurm?: boolean; maxGpus?: number | null } = {}) {
  const world = makeWorld()
  cleanups.push(() => rmSync(world.root, { recursive: true, force: true }))
  const { project } = world
  git(project, 'init', '-q')
  git(project, 'config', 'user.email', 'a@b.c')
  git(project, 'config', 'user.name', 'a')
  await createExperiment(project, 'lora')
  writeFileSync(join(project, 'train.py'), 'print("hello")\n')
  // A link in the code that points outside the mirror, for the path-escape refusal.
  symlinkSync('/', join(project, 'escape'))
  git(project, 'add', '-A')
  git(project, 'commit', '-q', '-m', 'first')

  const base = world.serverBase('b')
  const venv = join(world.root, 'venv')
  mkdirSync(join(venv, 'bin'), { recursive: true })
  writeFileSync(join(venv, 'bin', 'activate'), `export PATH="${dirname(process.execPath)}:$PATH"\n`)
  const data = join(world.root, 'data')
  mkdirSync(data)

  const relay = await FakeRelay.start({ key: 'person-relay-key' })
  cleanups.push(() => relay.close())

  // Server B: its store, its runs, its shell (SLURM answered), its RPC server behind the relay.
  const userB = join(world.root, 'b-user')
  mkdirSync(userB)
  const storeB = createResearchMirrorStore(() => join(userB, 'research-mirrors.json'))
  let job: { state: string; exit: string } | null = null
  const commandsB: string[] = []
  const opsB = withAnswers(
    createLocalHostOps('B'),
    (command) => {
      if (command.includes('@@aster-preflight:start')) {
        return preflightOutput({ data: { imgs: true } })
      }
      if (command.includes('sbatch --parsable')) {
        job = { state: 'RUNNING', exit: '0:0' }
        return '4242\n'
      }
      if (command.startsWith('sacct') && job) {
        return `4242|${job.state}|${job.exit}|2026-12-14T10:00:00|Unknown|00:00:10\n@@aster-squeue\n`
      }
      if (command.startsWith('scancel')) {
        job = { state: 'CANCELLED by 1000', exit: '0:15' }
        return ''
      }
      return undefined
    },
    commandsB
  )
  const targetDeps: ResearchMirrorTargetDeps = {
    now: () => new Date(),
    store: storeB,
    runs: createResearchMirrorTargetRuns(() => join(userB, 'research-mirror-runs.json')),
    processes: createResearchMirrorProcesses(),
    ops: opsB,
    sample: async () => (options.slurm ? slurmCluster(8, 2) : sample()),
    harness: () => ({ cli: HARNESS_CLI, node: process.execPath })
  }
  const serverB = new OrcaRuntimeRpcServer({
    methods: [
      ...STATUS_METHODS,
      ...createResearchMirrorMethods({ admin: () => adminB, target: () => targetDeps })
    ],
    runtime: new OrcaRuntimeService(),
    userDataPath: userB,
    enableWebSocket: true,
    wsPort: 0,
    pinnedBindHost: '127.0.0.1'
  })
  await serverB.start()
  cleanups.push(() => serverB.stop())
  const relayB = new OrcadPhoneRelay({ userDataPath: userB, rpc: serverB })
  relayB.start(relay.url)
  cleanups.push(() => relayB.stop())
  const adminB: ResearchMirrorAdminDeps = { store: storeB, access: relayB, now: () => new Date() }

  // Server A: its store and its own relay setting; it has no RPC server in this test.
  const userA = join(world.root, 'a-user')
  const storeA = createResearchMirrorStore(() => join(userA, 'research-mirrors.json'))
  let relayA: string | null = relay.url
  const adminA: ResearchMirrorAdminDeps = {
    store: storeA,
    access: {
      relayUrl: () => relayA,
      mintMirrorPeer: () => {
        throw new Error('A is not the target')
      },
      revokeMirrorPeer: () => false
    },
    now: () => new Date()
  }

  // The person approves the card: the desktop admits on B, then adopts on A.
  const id = 'mir_abcdefghijkl'
  const terms: ResearchMirrorTerms = {
    project: { name: 'paper', homePath: project },
    home: { label: 'A' },
    target: { label: 'B' },
    base,
    datasets: { imgs: data },
    env: { venv },
    maxGpus: options.maxGpus === undefined ? 4 : options.maxGpus,
    maxHours: 12
  }
  const admitted = await admitResearchMirror(adminB, { id, terms }, DESKTOP)
  await adoptResearchMirror(
    adminA,
    { mirror: admitted.mirror, connection: admitted.connection },
    DESKTOP
  )
  const homeMirror = async () =>
    (await storeA.list()).find((item): item is HomeMirror => item.role === 'home')

  const registered: ResearchRemoteActiveRun[] = []
  const launches: Promise<void>[] = []
  const homeDeps: ResearchMirrorRouteDeps = {
    now: () => new Date(),
    home: createLocalHostOps('A'),
    store: storeA,
    relayUrl: () => relayA,
    peer: (mirror) => relayMirrorPeer(mirror, relayA),
    sampleHome: async () => slurmCluster(8, 8, 3),
    register: async (run) => {
      registered.push(run)
    },
    afterLaunch: (work) => launches.push(work)
  }

  async function homeRun(runId: string) {
    const snapshot = await snapshotForRemoteRun(project, project, { allowDirty: false })
    const staged = await stageRemoteCode(project, runId, snapshot)
    const created = await createRun(
      project,
      { experiment: 'lora', name: runId, id: runId, command: 'train' },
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
          host: 'a',
          platform: 'linux',
          pid: null,
          harnessPid: null,
          signal: null,
          argv: [],
          cwd: project,
          by: 'aster-remote'
        },
        job: null,
        agent: null,
        files: {}
      }
    )
    await updateRunManifest(created.paths, (manifest: object) => ({
      ...manifest,
      remote: { server: 'B', phase: 'placing' }
    }))
    const launch = (argv: string[], extra: Partial<ResearchRemoteRunLaunch> = {}) =>
      ({
        server: 'B',
        project,
        experiment: 'lora',
        name: runId,
        runId,
        argv,
        cwd: '',
        gpus: 1,
        timeLimit: '1:00:00',
        data: ['imgs'],
        commit: snapshot.commit,
        dirty: false,
        repoRoot: snapshot.repoRoot,
        projectSubdir: '',
        execArgs: [],
        stageDirectory: staged.stage,
        proposal: null,
        ...extra
      }) satisfies ResearchRemoteRunLaunch
    const plan = (argv: string[], extra: Partial<ResearchRemoteRunLaunch> = {}) => {
      const { stageDirectory: _stage, proposal: _proposal, ...request } = launch(argv, extra)
      return request
    }
    const manifest = () => parseResearchRunManifest(readFileSync(created.paths.manifest, 'utf8'))
    return { created, launch, plan, manifest, snapshot }
  }

  async function syncUntilEnded(run: ResearchRemoteActiveRun) {
    const mirror = await homeMirror()
    if (!mirror) {
      throw new Error('no home mirror')
    }
    let current = { ...run, mirrorId: mirror.id }
    return until(
      async () => {
        const result = await syncMirrorRun(
          {
            now: () => new Date(),
            home: createLocalHostOps('A'),
            peer: relayMirrorPeer(mirror, relayA)
          },
          current
        )
        current = { ...current, ...result.run }
        return result
      },
      (result) => result.ended
    )
  }

  return {
    world,
    project,
    base,
    relay,
    relayB,
    serverB,
    storeA,
    storeB,
    adminA,
    adminB,
    admitted,
    homeDeps,
    homeRun,
    registered,
    launches,
    commandsB,
    homeMirror,
    syncUntilEnded,
    setJob: (state: string, exit = '0:0') => {
      job = { state, exit }
    },
    relayOff: () => {
      relayA = null
    }
  }
}

async function until<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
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

describe('a Run sent through a registered mirror, with no desktop', () => {
  it('plans, carries the code through the relay, runs it detached on B, and copies results home', async () => {
    const s = await setup()
    const run = await s.homeRun('run-1')
    const planned = await routeThroughMirror(s.homeDeps, 'researchRemote.plan', run.plan(['x']))
    expect(planned).not.toBe(NOT_MIRRORED)
    if (planned === NOT_MIRRORED) {
      return
    }
    expect(planned.route).toBe('relay')
    expect(planned.refusals).toEqual([])
    expect(planned.plan?.servers.map((server) => [server.name, server.home])).toEqual([
      ['A', true],
      ['B', false]
    ])

    const accepted = await routeThroughMirror(
      s.homeDeps,
      'researchRemote.launch',
      run.launch([
        'sh',
        '-c',
        `echo 'ASTER_METRIC {"step":1,"metrics":{"loss":0.5}}'; echo "data at $ASTER_DATASET_IMGS"; echo 'ASTER_METRIC {"step":2,"metrics":{"loss":0.25}}'; echo big > "$ASTER_RUN_ARTIFACTS/best.pt"`
      ])
    )
    expect(accepted).toMatchObject({ route: 'relay', server: 'B', phase: 'shipping' })
    await Promise.all(s.launches)
    const active = s.registered.at(-1)
    expect(active).toMatchObject({ mirrorId: 'mir_abcdefghijkl', launcher: 'detached' })
    if (!active) {
      return
    }
    // The code on B is the commit, inside the mirror's folder, from B's own records.
    expect(active.runDirectory.startsWith(`${s.base}/.aster-remote/paper/`)).toBe(true)
    expect(git(join(active.runDirectory, 'repo'), 'rev-parse', 'HEAD')).toBe(run.snapshot.commit)
    expect(run.manifest().remote).toMatchObject({
      route: 'relay',
      mirror: 'mir_abcdefghijkl',
      server: 'B',
      launcher: 'detached'
    })

    await s.syncUntilEnded(active)
    const home = run.manifest()
    expect(home.execution).toMatchObject({
      state: 'succeeded',
      exitCode: 0,
      source: 'aster-remote',
      evidence: 'process-exit'
    })
    expect(home.remote).toMatchObject({ phase: 'ended', route: 'relay', error: null })
    expect(home.remote?.artifacts?.[0]).toMatch(/artifacts\/best\.pt@B$/)
    const losses = readFileSync(run.created.paths.metrics, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line).metrics.loss)
    expect(losses).toEqual([0.5, 0.25])
    expect(readFileSync(run.created.paths.log, 'utf8')).toContain(
      `data at ${join(s.world.root, 'data')}`
    )
    expect(existsSync(join(run.created.paths.run, 'digest.json'))).toBe(true)
    // B wrote the exit code itself, so it survives a restart of its runtime.
    expect(readFileSync(join(active.runDirectory, 'exit.code'), 'utf8').trim()).toBe('0')
  }, 90_000)

  it('cancels a detached Run on B through the relay; the harness records it cancelled', async () => {
    const s = await setup()
    const run = await s.homeRun('run-2')
    await routeThroughMirror(
      s.homeDeps,
      'researchRemote.launch',
      run.launch(['sh', '-c', 'sleep 60'])
    )
    await Promise.all(s.launches)
    const active = s.registered.at(-1)
    if (!active) {
      throw new Error('not launched')
    }
    const remoteManifest = join(active.projectRoot, '.aster/experiments/lora/runs/run-2/run.json')
    await until(async () => existsSync(remoteManifest), Boolean)
    const cancelled = await routeThroughMirror(s.homeDeps, 'researchRemote.cancel', {
      project: s.project,
      experiment: 'lora',
      runId: 'run-2'
    })
    expect(cancelled).toMatchObject({ route: 'relay', state: 'cancelling', how: 'signal' })
    await s.syncUntilEnded(active)
    expect(run.manifest().execution?.state).toBe('cancelled')
  }, 90_000)

  it('submits to SLURM on B and cancels with scancel', async () => {
    const s = await setup({ slurm: true })
    const run = await s.homeRun('run-3')
    await routeThroughMirror(s.homeDeps, 'researchRemote.launch', run.launch(['true']))
    await Promise.all(s.launches)
    expect(s.registered.at(-1)).toMatchObject({ launcher: 'slurm', jobId: '4242' })
    expect(run.manifest().remote).toMatchObject({ phase: 'queued', jobId: '4242' })
    const cancelled = await routeThroughMirror(s.homeDeps, 'researchRemote.cancel', {
      project: s.project,
      experiment: 'lora',
      runId: 'run-3'
    })
    expect(cancelled).toMatchObject({ state: 'cancelling', how: 'scancel' })
    expect(s.commandsB.some((command) => command.startsWith('scancel'))).toBe(true)
  }, 90_000)

  it('a mirror credential reaches nothing but the mirror methods on B', async () => {
    const s = await setup()
    const connection = new RemoteRuntimeRequestConnection({
      endpoint: s.admitted.connection.endpoint,
      hostPublicKeyB64: s.admitted.connection.hostPublicKeyB64,
      credential: { kind: 'token', deviceToken: s.admitted.connection.deviceToken }
    })
    cleanups.push(() => connection.close())
    const status = await connection.request('status.get', null, 20_000)
    expect(status).toMatchObject({ ok: false })
    if (!status.ok) {
      expect(status.error.message).toMatch(/not available to another server sending Runs/)
    }
    // Nor can it register itself a wider mirror.
    const admit = await connection.request('researchMirror.admit', {}, 20_000)
    expect(admit).toMatchObject({ ok: false })
  }, 60_000)

  it('refuses a launch over the mirror’s limits, whatever A approved', async () => {
    const s = await setup({ maxGpus: 1 })
    const run = await s.homeRun('run-4')
    const planned = await routeThroughMirror(
      s.homeDeps,
      'researchRemote.plan',
      run.plan(['true'], { gpus: 2, timeLimit: '20:00:00' })
    )
    expect(planned !== NOT_MIRRORED && planned.refusals.join(' ')).toMatch(
      /at most 1 GPU per Run[\s\S]*at most 12 h/
    )
  }, 60_000)

  it('refuses a path escape through a link in the code', async () => {
    const s = await setup()
    const run = await s.homeRun('run-5')
    await expect(
      routeThroughMirror(
        s.homeDeps,
        'researchRemote.launch',
        run.launch(['true'], { cwd: 'escape' })
      ).then(() => Promise.all(s.launches))
    ).rejects.toThrow(/outside this mirror's folder/)
    expect(run.manifest().remote).toMatchObject({ phase: 'failed-to-start' })
    expect(run.manifest().execution?.state).toBe('failed')
  }, 60_000)

  it('after the person revokes the mirror, B refuses and A ends the home Run with the reason', async () => {
    const s = await setup()
    const mirror = await s.homeMirror()
    if (!mirror) {
      throw new Error('no mirror')
    }
    expect(await revokeResearchMirror(s.adminB, { id: mirror.id }, DESKTOP)).toEqual({
      revoked: true
    })
    // B also revoked the credential: the relay connection itself is refused now.
    await expect(
      relayMirrorPeer(mirror, s.relay.url).call('researchMirror.peer.preflight', {
        mirrorId: mirror.id,
        gpus: 0,
        timeLimit: '10',
        data: []
      })
    ).rejects.toThrow()
    const run = await s.homeRun('run-6')
    const planned = await routeThroughMirror(s.homeDeps, 'researchRemote.plan', run.plan(['true']))
    expect(planned !== NOT_MIRRORED && planned.refusals.length).toBeGreaterThan(0)
    expect(await revokeResearchMirror(s.adminA, { id: mirror.id }, DESKTOP)).toEqual({
      revoked: true
    })
    expect(await routeThroughMirror(s.homeDeps, 'researchRemote.plan', run.plan(['true']))).toBe(
      NOT_MIRRORED
    )
  }, 60_000)

  it('a Run in flight when the mirror is revoked ends at home with the reason', async () => {
    const s = await setup()
    const run = await s.homeRun('run-8')
    await routeThroughMirror(
      s.homeDeps,
      'researchRemote.launch',
      run.launch(['sh', '-c', 'sleep 2'])
    )
    await Promise.all(s.launches)
    const active = s.registered.at(-1)
    const mirror = await s.homeMirror()
    if (!active || !mirror) {
      throw new Error('not launched')
    }
    await revokeResearchMirror(s.adminB, { id: mirror.id }, DESKTOP)
    // The next pass is refused by B; the Run is kept with the reason, not lost.
    await expect(
      syncMirrorRun(
        {
          now: () => new Date(),
          home: createLocalHostOps('A'),
          peer: relayMirrorPeer(mirror, s.relay.url)
        },
        { ...active, mirrorId: mirror.id }
      )
    ).rejects.toThrow()
    await endRevokedMirrorRun({ now: () => new Date(), home: createLocalHostOps('A') }, active, 'B')
    expect(run.manifest().execution).toMatchObject({ state: 'failed', evidence: 'mirror-revoked' })
    expect(run.manifest().remote?.error).toMatch(/mirror on B was revoked/)
  }, 60_000)

  it('falls back to the desktop route when this server’s relay is off', async () => {
    const s = await setup()
    const run = await s.homeRun('run-7')
    s.relayOff()
    expect(await routeThroughMirror(s.homeDeps, 'researchRemote.plan', run.plan(['true']))).toBe(
      NOT_MIRRORED
    )
    expect(
      await routeThroughMirror(s.homeDeps, 'researchRemote.launch', run.launch(['true']))
    ).toBe(NOT_MIRRORED)
  }, 60_000)
})
