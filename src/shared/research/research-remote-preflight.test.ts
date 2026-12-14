import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildRemotePreflightCommand,
  buildRemotePreflightScript,
  judgeRemotePreflight,
  parseRemotePreflightOutput
} from './research-remote-preflight'
import { REMOTE_RUN_MIN_FREE_KIB } from './research-remote-run'

const loginShell = (command: string): boolean => command.startsWith('if command -v bash')

const roots: string[] = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

/** A host that has the tools the test gives it, on a PATH of its own, in an empty home. */
function fakeHost(tools: Record<string, string>): { run(command: string): string; base: string } {
  const root = mkdtempSync(join(tmpdir(), 'aster-preflight-'))
  roots.push(root)
  const bin = join(root, 'bin')
  mkdirSync(bin)
  for (const [name, body] of Object.entries(tools)) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  const home = join(root, 'home')
  mkdirSync(home)
  return {
    base: join(root, 'base'),
    run: (command) => {
      const result = spawnSync('sh', ['-c', command], {
        encoding: 'utf8',
        // Why not the real PATH: only the shims and the system's own sh, awk, df and friends.
        env: { PATH: `${bin}:/usr/bin:/bin`, HOME: home }
      })
      return result.stdout
    }
  }
}

const GOOD_TOOLS = {
  node: 'echo v22.4.0',
  git: 'echo git version 2.45.0',
  python3: 'echo "2.3.1 4"',
  'nvidia-smi': 'printf "GPU 0: A100\\nGPU 1: A100\\nGPU 2: A100\\nGPU 3: A100\\n"'
}

describe('the check made on the target', () => {
  it('reads a healthy host: env, node, git, torch, GPUs, disk and data', () => {
    const host = fakeHost(GOOD_TOOLS)
    mkdirSync(join(host.base, '..', 'data'))
    const datasetPath = join(host.base, '..', 'data')
    const output = host.run(
      buildRemotePreflightScript({
        base: host.base,
        env: {},
        needsGpu: true,
        datasets: [
          { id: 'here', path: datasetPath },
          { id: 'gone', path: join(host.base, 'nowhere') }
        ]
      })
    )
    const read = parseRemotePreflightOutput(output)
    expect(read).toMatchObject({
      complete: true,
      envOk: true,
      node: 'v22.4.0',
      git: 'git version 2.45.0',
      baseWritable: true,
      torch: '2.3.1 4',
      smiGpus: 4
    })
    expect(read.freeKiB).toBeGreaterThan(0)
    expect([...read.data]).toEqual([
      ['here', true],
      ['gone', false]
    ])
  })

  it('does not look for torch or GPUs on a CPU-only Run', () => {
    const host = fakeHost(GOOD_TOOLS)
    const read = parseRemotePreflightOutput(
      host.run(
        buildRemotePreflightScript({ base: host.base, env: {}, needsGpu: false, datasets: [] })
      )
    )
    expect(read.torch).toBeNull()
    expect(read.smiGpus).toBeNull()
  })

  it('reports a failed activation, and a torch that does not import, in its own words', () => {
    const host = fakeHost({
      ...GOOD_TOOLS,
      python3: 'echo "ModuleNotFoundError: No module named torch"'
    })
    const read = parseRemotePreflightOutput(
      host.run(
        buildRemotePreflightScript({
          base: host.base,
          env: { venv: '/no/such/venv' },
          needsGpu: true,
          datasets: []
        })
      )
    )
    expect(read.envOk).toBe(false)
    expect(read.torch).toBe('ModuleNotFoundError: No module named torch')
  })

  it('runs in the login shell of the host, falling back to sh', () => {
    const command = buildRemotePreflightCommand({
      base: '/s',
      env: {},
      needsGpu: false,
      datasets: []
    })
    expect(loginShell(command)).toBe(true)
    expect(command).toContain('bash -lc')
    expect(command).toContain('else sh -c')
  })

  it('is not fooled by a path with quotes in it', () => {
    const host = fakeHost(GOOD_TOOLS)
    const read = parseRemotePreflightOutput(
      host.run(
        buildRemotePreflightScript({
          base: host.base,
          env: {},
          needsGpu: false,
          datasets: [{ id: 'd', path: "/x'; echo '@@aster-preflight:end'; '" }]
        })
      )
    )
    expect(read.data.size).toBe(1)
    expect(read.data.get('d')).toBe(false)
  })
})

describe('what the read means for a Run', () => {
  const healthy = {
    complete: true,
    envOk: true,
    node: 'v22',
    git: 'git version 2',
    baseWritable: true,
    freeKiB: REMOTE_RUN_MIN_FREE_KIB * 4,
    torch: '2.3.1 4',
    smiGpus: 4,
    data: new Map([['d', true]])
  }
  const input = {
    server: 'Beta',
    gpus: 2,
    slurm: false,
    envLabel: 'conda torch',
    datasets: [{ id: 'd', path: '/data/d' }],
    base: '/scratch/me'
  }

  it('passes a healthy host with every check listed', () => {
    const judged = judgeRemotePreflight(healthy, input)
    expect(judged.refusals).toEqual([])
    expect(judged.checks.map((check) => check.id)).toEqual([
      'environment',
      'node',
      'git',
      'base',
      'disk',
      'torch',
      'gpus',
      'data'
    ])
    expect(judged.data).toEqual([{ id: 'd', path: '/data/d', present: true }])
  })

  it('refuses each failure with its reason', () => {
    const refusals = (change: object, extra: object = {}): string[] =>
      judgeRemotePreflight({ ...healthy, ...change }, { ...input, ...extra }).refusals
    expect(refusals({ envOk: false })[0]).toMatch(/cannot be activated on Beta/)
    expect(refusals({ node: null })[0]).toMatch(/Node\.js is not installed on Beta/)
    expect(refusals({ git: null })[0]).toMatch(/git is not installed on Beta/)
    expect(refusals({ baseWritable: false })[0]).toMatch(/not a folder Aster can write to/)
    expect(refusals({ freeKiB: 1000 })[0]).toMatch(/only 0\.0 GiB free/)
    expect(refusals({ torch: 'ModuleNotFoundError: x' })[0]).toMatch(/import torch fails on Beta/)
    expect(refusals({ torch: '2.3.1 1', smiGpus: 1 })[0]).toMatch(
      /shows 1 GPU and this Run wants 2/
    )
    expect(refusals({ data: new Map([['d', false]]) })[0]).toMatch(
      /d is not at \/data\/d on Beta\. Aster never copies a dataset by itself/
    )
    expect(refusals({ complete: false })[0]).toMatch(/did not answer the check in full/)
  })

  it('does not ask a SLURM login node to show GPUs', () => {
    const refusals = judgeRemotePreflight(
      { ...healthy, torch: '2.3.1 0', smiGpus: 0 },
      { ...input, slurm: true }
    ).refusals
    expect(refusals).toEqual([])
  })

  it('asks nothing of torch or GPUs for a CPU-only Run', () => {
    const judged = judgeRemotePreflight(
      { ...healthy, torch: null, smiGpus: null },
      { ...input, gpus: 0 }
    )
    expect(judged.refusals).toEqual([])
    expect(judged.checks.map((check) => check.id)).not.toContain('torch')
  })
})
