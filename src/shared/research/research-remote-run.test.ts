import { describe, expect, it } from 'vitest'
import { parseResearchHostsFile, researchHostActivationLines } from './research-remote-hosts'
import {
  buildDetachedStartCommand,
  buildRemoteCodeCommand,
  buildRemoteLaunchScript,
  remoteDatasetVariable,
  remoteProjectRoot
} from './research-remote-launch'
import {
  formatResearchWaitSeconds,
  parseTimeLimitSeconds,
  placementComparisonText,
  placementServerLine,
  remoteArtifactRef,
  remoteProjectFolderName,
  remoteRunDirectory,
  researchPlacementSchema,
  researchRemoteApprovalReasons,
  researchRemoteRunRequestSchema,
  researchRunRemoteSchema
} from './research-remote-run'
import { parseResearchRunManifest } from './research-run-manifest'

describe('time limits and the approval threshold', () => {
  it.each([
    ['90', 5400],
    ['1:30', 90],
    ['2:00:00', 7200],
    ['1-12', 129_600],
    ['1-12:30', 131_400],
    ['1-00:00:30', 86_430]
  ])('reads %s as %i seconds the way SLURM does', (text, seconds) => {
    expect(parseTimeLimitSeconds(text)).toBe(seconds)
  })

  it.each(['soon', '', '1h', '-5', '1-', '1:2:3:4'])('does not read %j', (text) => {
    expect(parseTimeLimitSeconds(text)).toBeNull()
  })

  it('needs a decision over 1 GPU or over 2 hours, and not at the limits', () => {
    expect(researchRemoteApprovalReasons({ gpus: 1, timeSeconds: 7200 })).toEqual([])
    expect(researchRemoteApprovalReasons({ gpus: 0, timeSeconds: 60 })).toEqual([])
    expect(researchRemoteApprovalReasons({ gpus: 2, timeSeconds: 7200 })).toEqual(['gpus'])
    expect(researchRemoteApprovalReasons({ gpus: 1, timeSeconds: 7201 })).toEqual(['time'])
    expect(researchRemoteApprovalReasons({ gpus: 8, timeSeconds: 86_400 })).toEqual([
      'gpus',
      'time'
    ])
  })
})

describe('how the comparison reads', () => {
  it('formats waits', () => {
    expect(formatResearchWaitSeconds(20)).toBe('1 min')
    expect(formatResearchWaitSeconds(45 * 60)).toBe('45 min')
    expect(formatResearchWaitSeconds(80 * 60)).toBe('1 h 20 min')
    expect(formatResearchWaitSeconds(3 * 3600)).toBe('3 h')
    expect(formatResearchWaitSeconds(30 * 3600)).toBe('1 d 6 h')
  })

  it('writes the contract example: ALPHA 0/8 free, ~3 h wait · Beta 4/8 free', () => {
    const alpha = placementServerLine({
      name: 'ALPHA',
      state: 'ok',
      gpusFree: 0,
      gpusTotal: 8,
      waitSeconds: 3 * 3600,
      slurm: true
    })
    const beta = placementServerLine({
      name: 'Beta',
      state: 'ok',
      gpusFree: 4,
      gpusTotal: 8,
      waitSeconds: 0,
      slurm: false
    })
    expect(placementComparisonText([{ line: alpha }, { line: beta }])).toBe(
      'ALPHA 0/8 free, ~3 h wait · Beta 4/8 free'
    )
  })

  it('says so when a server cannot be read, and never guesses its GPUs', () => {
    const base = { gpusFree: null, gpusTotal: null, waitSeconds: null, slurm: false }
    expect(placementServerLine({ ...base, name: 'GAMMA', state: 'unreachable' })).toBe(
      'GAMMA not reachable'
    )
    expect(placementServerLine({ ...base, name: 'Box', state: 'ok' })).toBe('Box GPUs unknown')
    expect(placementServerLine({ ...base, name: 'Box', state: 'ok', gpusFree: 3 })).toBe(
      'Box 3 free'
    )
  })
})

describe('where things go on the server', () => {
  it('uses .aster-remote under the base, by project and Run', () => {
    expect(remoteRunDirectory('/scratch/me/', 'my-paper', 'run-1')).toBe(
      '/scratch/me/.aster-remote/my-paper/run-1'
    )
    expect(remoteProjectRoot('/s/.aster-remote/p/r', 'sub/dir')).toBe(
      '/s/.aster-remote/p/r/repo/sub/dir'
    )
    expect(remoteProjectRoot('/s/.aster-remote/p/r', '')).toBe('/s/.aster-remote/p/r/repo')
  })

  it('makes a safe folder name for any project path', () => {
    expect(remoteProjectFolderName('/Users/me/My Paper (v2)/')).toBe('My-Paper-v2')
    expect(remoteProjectFolderName('/')).toBe('project')
    expect(remoteProjectFolderName('/a/..')).toBe('project')
  })

  it('writes a big file left on the server as path@server', () => {
    expect(remoteArtifactRef('/scratch/me/ckpt/best.pt', 'beta')).toBe(
      '/scratch/me/ckpt/best.pt@beta'
    )
  })

  it('names a dataset variable from its id', () => {
    expect(remoteDatasetVariable('image-net.v2')).toBe('ASTER_DATASET_IMAGE_NET_V2')
  })
})

describe('the host map (aster_hosts/v1)', () => {
  const good = JSON.stringify({
    schema: 'aster_hosts/v1',
    servers: {
      Beta: {
        base: '/scratch/me',
        datasets: { imagenet: '/data/imagenet' },
        env: { conda: 'torch' }
      },
      lab: { base: '/home/me/runs' }
    }
  })

  it('reads servers with their base, datasets and environment', () => {
    const read = parseResearchHostsFile(good, '.aster/hosts.json')
    expect(read.ok).toBe(true)
    if (read.ok) {
      expect(read.document.servers.lab).toEqual({ base: '/home/me/runs', datasets: {}, env: {} })
      expect(read.document.servers.Beta.datasets.imagenet).toBe('/data/imagenet')
    }
  })

  it.each([
    ['a missing file', null, /There is no \.aster\/hosts\.json/],
    ['bad JSON', '{', /not valid JSON/],
    ['a relative base', '{"servers":{"a":{"base":"scratch"}}}', /absolute path/],
    ['a base with ..', '{"servers":{"a":{"base":"/s/../etc"}}}', /cannot contain \.\./],
    [
      'two environments',
      '{"servers":{"a":{"base":"/s","env":{"conda":"x","venv":"/v"}}}}',
      /one of conda, venv or module/
    ],
    ['a stray key', '{"servers":{"a":{"base":"/s","ssh":"x"}}}', /servers\.a/],
    [
      'a dataset id with a space',
      '{"servers":{"a":{"base":"/s","datasets":{"my data":"/d"}}}}',
      /servers\.a\.datasets/
    ],
    ['another schema', '{"schema":"aster_hosts/v2","servers":{}}', /aster_hosts\/v1/]
  ])('refuses %s with a sentence to act on', (_name, text, message) => {
    const read = parseResearchHostsFile(text, '.aster/hosts.json')
    expect(read.ok).toBe(false)
    if (!read.ok) {
      expect(read.message).toMatch(message)
    }
  })

  it('activates conda, a venv, or modules, quoted', () => {
    expect(researchHostActivationLines({ conda: 'my env' }).at(-1)).toBe("conda activate 'my env'")
    expect(researchHostActivationLines({ venv: '/home/me/.venv/' })).toEqual([
      "[ -f '/home/me/.venv/bin/activate' ] && . '/home/me/.venv/bin/activate'"
    ])
    expect(researchHostActivationLines({ module: ['cuda/12.1', 'python/3.11'] }).at(-1)).toBe(
      "module load 'cuda/12.1' 'python/3.11'"
    )
    expect(researchHostActivationLines({})).toEqual([])
  })
})

describe('the request and what is written into the Run', () => {
  const request = {
    server: 'Beta',
    project: '/home/me/paper',
    experiment: 'lora',
    name: 'seed 1',
    runId: 'run-1',
    argv: ['python', 'train.py'],
    cwd: '',
    gpus: 1,
    timeLimit: '1:00:00',
    data: [],
    commit: 'abcdef1234',
    dirty: false,
    repoRoot: '/home/me/paper',
    projectSubdir: '',
    execArgs: []
  }

  it('accepts a request and refuses a relative project path or a stray field', () => {
    expect(researchRemoteRunRequestSchema.safeParse(request).success).toBe(true)
    expect(researchRemoteRunRequestSchema.safeParse({ ...request, project: 'paper' }).success).toBe(
      false
    )
    expect(
      researchRemoteRunRequestSchema.safeParse({ ...request, shell: 'rm -rf /' }).success
    ).toBe(false)
    expect(
      researchRemoteRunRequestSchema.safeParse({ ...request, commit: 'main; rm' }).success
    ).toBe(false)
  })

  it('parses the remote block of a Run, and a malformed one never hides the Run', () => {
    const manifest = parseResearchRunManifest(
      JSON.stringify({
        schemaVersion: 1,
        remote: {
          server: 'Beta',
          phase: 'running',
          artifacts: ['/s/ckpt.pt@Beta'],
          pid: 'not a number',
          syncedAt: '2026-12-14T10:00:00.000Z'
        }
      })
    )
    expect(manifest.remote?.server).toBe('Beta')
    expect(manifest.remote?.pid).toBeUndefined()
    expect(manifest.remote?.artifacts).toEqual(['/s/ckpt.pt@Beta'])
    expect(
      parseResearchRunManifest('{"schemaVersion":1,"remote":{"phase":"nope"}}').remote
    ).toBeUndefined()
    expect(researchRunRemoteSchema.safeParse({ server: 'E', phase: 'placing' }).success).toBe(true)
  })

  it('parses a placement and drops what it does not know', () => {
    const placement = researchPlacementSchema.parse({
      schema: 'aster_placement/v1',
      digest: 'abc',
      server: 'Beta',
      gpus: 2,
      reasons: ['gpus', 'nonsense'],
      servers: [{ name: 'ALPHA', gpusFree: 0, state: 'weird' }]
    })
    expect(placement.reasons).toEqual([])
    expect(placement.servers[0].state).toBe('ok')
    expect(
      researchPlacementSchema.safeParse({ schema: 'other', digest: 'a', server: 's' }).success
    ).toBe(false)
  })
})

describe('commands built for the server', () => {
  it('starts the script detached and reads the pid the script wrote for itself', () => {
    const command = buildDetachedStartCommand('/s/r')
    expect(command).toContain("cd '/s/r'")
    expect(command).toContain('nohup $S bash launch.sh > launch.log 2>&1 < /dev/null &')
    expect(command).toContain('cat launch.pid')
  })

  it('quotes every word of the agent command and the paths', () => {
    const script = buildRemoteLaunchScript({
      runRef: 'lora/run-1',
      runDirectory: '/s/.aster-remote/p/r',
      server: 'Beta',
      projectRoot: '/s/.aster-remote/p/r/repo',
      cwd: "/s/.aster-remote/p/r/repo/it's here",
      harnessCli: '/s/.aster-remote/.harness/abc/cli.mjs',
      env: { conda: 'torch' },
      datasets: [{ id: 'imagenet', path: '/data/ima genet' }],
      runId: 'run-1',
      experiment: 'lora',
      name: 'seed 1; rm -rf /',
      execArgs: ['--metric-def', 'loss:minimize'],
      argv: ['python', 'train.py', '--note', "a'b $(whoami)"]
    })
    expect(script.startsWith('#!/bin/bash -l\n')).toBe(true)
    expect(script).toContain("echo $$ > '/s/.aster-remote/p/r/launch.pid'")
    expect(script).toContain("cd '/s/.aster-remote/p/r/repo/it'\\''s here' || exit 1")
    expect(script).toContain("conda activate 'torch'")
    expect(script).toContain("export ASTER_DATASET_IMAGENET='/data/ima genet'")
    expect(script).toContain("--name 'seed 1; rm -rf /'")
    expect(script).toContain("-- python train.py --note 'a'\\''b $(whoami)'")
    expect(script).toContain("--id 'run-1'")
    expect(script).toContain('--metric-def loss:minimize -- python train.py')
    expect(script.trimEnd().split('\n').at(-1)).toMatch(/^exec node /)
  })

  it('checks out the exact commit and applies the patch only when there is one', () => {
    const clean = buildRemoteCodeCommand({ runDirectory: '/s/r', commit: 'abc1234', patch: false })
    expect(clean).toContain("git -C repo checkout -q --detach 'abc1234'")
    expect(clean).not.toContain('git -C repo apply')
    expect(
      buildRemoteCodeCommand({ runDirectory: '/s/r', commit: 'abc1234', patch: true })
    ).toContain('git -C repo apply --whitespace=nowarn ../code.patch')
  })
})
