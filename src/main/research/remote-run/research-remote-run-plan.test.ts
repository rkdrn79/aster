import { rmSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { createLocalHostOps } from './research-host-ops'
import { planRemoteRun } from './research-remote-run-plan'
import {
  fakeDeps,
  gpuBox,
  makeWorld,
  preflightOutput,
  request,
  slurmCluster,
  withAnswers,
  writeHosts,
  type FakeServer
} from './research-remote-run.test-support'

const worlds: string[] = []
afterEach(() => {
  worlds.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

function world(): ReturnType<typeof makeWorld> {
  const made = makeWorld()
  worlds.push(made.root)
  return made
}

function beta(
  scenario: Parameters<typeof preflightOutput>[0] = {},
  commands: string[] = []
): FakeServer {
  return {
    target: { id: 'ssh-beta', label: 'Beta', configHost: 'beta-gpu' },
    sample: gpuBox(8, 4),
    ops: withAnswers(
      createLocalHostOps('Beta'),
      (command) =>
        command.includes('@@aster-preflight:start') ? preflightOutput(scenario) : undefined,
      commands
    )
  }
}

describe('a plan before anything is sent', () => {
  it('compares the home server, the target and the project’s other servers', async () => {
    const w = world()
    const base = w.serverBase('beta')
    writeHosts(w.project, {
      Beta: { base, env: { conda: 'torch' } },
      Lab: { base: '/lab/runs' },
      Gamma: { base: '/gamma/runs' }
    })
    const waits: string[] = []
    const deps = fakeDeps({
      homeTargetId: 'ssh-alpha',
      homeLabel: 'ALPHA',
      waits,
      servers: [
        {
          target: { id: 'ssh-alpha', label: 'ALPHA' },
          sample: slurmCluster(8, 8, 14),
          ops: createLocalHostOps('ALPHA'),
          wait: 3 * 3600,
          budget: { maxGpus: 8, usedGpus: 6, availableGpus: 2 }
        },
        beta(),
        {
          target: { id: 'ssh-lab', label: 'Lab' },
          sample: gpuBox(2, 2),
          ops: createLocalHostOps('Lab'),
          wait: null
        },
        {
          target: { id: 'ssh-gamma', label: 'Gamma' },
          sample: new Error('Connection timed out'),
          ops: createLocalHostOps('Gamma')
        }
      ]
    })
    const { plan, refusals } = await planRemoteRun(deps, {
      ...request,
      project: w.project,
      gpus: 2,
      timeLimit: '4:00:00'
    })
    expect(refusals).toEqual([])
    expect(plan?.server).toBe('Beta')
    expect(plan?.launcher).toBe('detached')
    expect(plan?.env).toBe('conda torch')
    expect(plan?.runDirectory).toBe(`${base}/.aster-remote/paper/run-1`)
    expect(plan?.projectRoot).toBe(`${base}/.aster-remote/paper/run-1/repo`)
    expect(plan?.servers.map((server) => server.line)).toEqual([
      'ALPHA 0/8 free, ~3 h wait',
      'Beta 4/8 free',
      'Lab 0/2 free',
      'Gamma not reachable'
    ])
    expect(plan?.servers.map((server) => [server.home, server.chosen])).toEqual([
      [true, false],
      [false, true],
      [false, false],
      [false, false]
    ])
    expect(plan?.servers[0].budget).toEqual({ maxGpus: 8, usedGpus: 6, availableGpus: 2 })
    // The queue is asked only where GPUs are short: ALPHA (slurm, 0 free) and Lab (not slurm: skipped).
    expect(waits).toEqual(['ssh-alpha'])
    expect(plan?.approval).toEqual({
      needed: true,
      reasons: ['gpus', 'time'],
      limits: { gpus: 1, seconds: 7200 }
    })
    expect(plan?.checks.every((check) => check.ok)).toBe(true)
  })

  it('needs no decision at 1 GPU for 2 hours', async () => {
    const w = world()
    const base = w.serverBase('beta')
    writeHosts(w.project, { Beta: { base } })
    const { plan } = await planRemoteRun(fakeDeps({ servers: [beta()] }), {
      ...request,
      project: w.project,
      gpus: 1,
      timeLimit: '2:00:00'
    })
    expect(plan?.approval.needed).toBe(false)
  })

  it('answers to the target by its label, ssh-config alias or id', async () => {
    const w = world()
    const base = w.serverBase('beta')
    writeHosts(w.project, { Beta: { base } })
    for (const name of ['beta', 'BETA-GPU', 'ssh-beta']) {
      const { plan } = await planRemoteRun(fakeDeps({ servers: [beta()] }), {
        ...request,
        project: w.project,
        server: name
      })
      expect(plan?.server, name).toBe('Beta')
    }
  })

  it('uses SLURM when the target has it, and does not ask a login node for GPUs', async () => {
    const w = world()
    const base = w.serverBase('beta')
    writeHosts(w.project, { Beta: { base } })
    const server = { ...beta({ torch: '2.3.1 0', smi: 0 }), sample: slurmCluster(8, 2) }
    const { plan, refusals } = await planRemoteRun(fakeDeps({ servers: [server] }), {
      ...request,
      project: w.project,
      gpus: 2
    })
    expect(refusals).toEqual([])
    expect(plan?.launcher).toBe('slurm')
  })
})

describe('what stops a launch', () => {
  async function plan(
    setup: (w: ReturnType<typeof makeWorld>, base: string) => Record<string, unknown> | null,
    server: () => FakeServer = () => beta(),
    change: Partial<typeof request> = {}
  ): ReturnType<typeof planRemoteRun> {
    const w = world()
    const base = w.serverBase('beta')
    const hosts = setup(w, base)
    if (hosts) {
      writeHosts(w.project, hosts)
    }
    return planRemoteRun(fakeDeps({ servers: [server()] }), {
      ...request,
      project: w.project,
      ...change
    })
  }

  it('a project with no hosts.json cannot send a Run anywhere, and is told how to start one', async () => {
    const result = await plan(() => null)
    expect(result.plan).toBeNull()
    expect(result.refusals[0]).toMatch(/There is no \.aster\/hosts\.json/)
  })

  it('a server the project does not list is refused, even though Aster can reach it', async () => {
    const result = await plan(() => ({ Other: { base: '/x/y' } }))
    expect(result.plan).toBeNull()
    expect(result.refusals).toEqual([
      'Beta is not in .aster/hosts.json, so this project may not run there. Ask the person to add it.'
    ])
  })

  it('a server Aster does not know is refused', async () => {
    const result = await plan((_w, base) => ({ Beta: { base } }), undefined, { server: 'nowhere' })
    expect(result.refusals[0]).toMatch(/no SSH server named "nowhere"/)
  })

  it('the server the agent is on is refused: run it here', async () => {
    const w = world()
    const base = w.serverBase('beta')
    writeHosts(w.project, { Beta: { base } })
    const result = await planRemoteRun(
      fakeDeps({ homeTargetId: 'ssh-beta', homeLabel: 'Beta', servers: [beta()] }),
      { ...request, project: w.project }
    )
    expect(result.refusals).toEqual(['Beta is the server you are on. Run it here with run exec.'])
  })

  it('a time that is not a time limit', async () => {
    const result = await plan((_w, base) => ({ Beta: { base } }), undefined, { timeLimit: 'soon' })
    expect(result.refusals[0]).toMatch(/--time "soon" is not a time limit/)
  })

  it('a dataset the host map does not place on that server', async () => {
    const result = await plan((_w, base) => ({ Beta: { base } }), undefined, {
      data: ['imagenet']
    })
    expect(result.refusals[0]).toMatch(
      /Dataset "imagenet" has no path for Beta in \.aster\/hosts\.json\. Aster never copies a dataset/
    )
  })

  it('a dataset missing on the target is never copied: the person is asked', async () => {
    const result = await plan(
      (_w, base) => ({ Beta: { base, datasets: { imagenet: '/data/imagenet' } } }),
      () => beta({ data: { imagenet: false } }),
      { data: ['imagenet'] }
    )
    expect(result.refusals).toHaveLength(1)
    expect(result.refusals[0]).toMatch(/imagenet is not at \/data\/imagenet on Beta/)
    expect(result.refusals[0]).toMatch(/ask the person/)
    expect(result.plan?.data).toEqual([{ id: 'imagenet', path: '/data/imagenet', present: false }])
  })

  it.each([
    ['the environment cannot be activated', { env: false }, /cannot be activated/],
    [
      'torch does not import',
      { torch: 'ModuleNotFoundError: No module named torch' },
      /import torch fails on Beta/
    ],
    ['too few GPUs are visible', { torch: '2.3 1', smi: 1 }, /shows 1 GPU and this Run wants 2/],
    ['the disk is nearly full', { freeKiB: 1000 }, /free in .*; at least 2\.0 GiB is needed/],
    ['there is no Node for the harness', { node: '' }, /Node\.js is not installed/]
  ])('%s', async (_name, scenario, message) => {
    const result = await plan(
      (_w, base) => ({ Beta: { base, env: { conda: 'torch' } } }),
      () => beta(scenario),
      { gpus: 2 }
    )
    expect(result.refusals.join('\n')).toMatch(message)
    expect(result.plan).not.toBeNull()
  })

  it('a target that cannot be read is refused with its reason', async () => {
    const result = await plan(
      (_w, base) => ({ Beta: { base } }),
      () => ({ ...beta(), sample: new Error('Connection timed out') })
    )
    expect(result.refusals[0]).toMatch(/Beta could not be read: Connection timed out/)
  })

  it('a preflight that did not run is refused with the reason, not guessed', async () => {
    const result = await plan(
      (_w, base) => ({ Beta: { base } }),
      () => ({
        ...beta(),
        ops: withAnswers(createLocalHostOps('Beta'), () => ({ fail: 'Connection reset' }))
      })
    )
    expect(result.refusals[0]).toBe('The check on Beta did not run: Connection reset')
  })

  it('reports every reason at once', async () => {
    const result = await plan(
      (_w, base) => ({ Beta: { base, datasets: { d: '/data/d' } } }),
      () => beta({ env: false, node: '', data: { d: false } }),
      { data: ['d'], timeLimit: '4:00:00' }
    )
    expect(result.refusals.length).toBeGreaterThanOrEqual(3)
  })
})
