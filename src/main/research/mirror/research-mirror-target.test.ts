import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  researchMirrorLaunchSpecSchema,
  type ResearchMirrorRecord
} from '../../../shared/research/research-mirror'
import { createLocalHostOps } from '../remote-run/research-host-ops'
import { sample } from '../remote-run/research-remote-run.test-support'
import { assertResolvedInsideBase, isInsideBase } from './research-mirror-paths'
import { createResearchMirrorStore } from './research-mirror-store'
import {
  createResearchMirrorProcesses,
  createResearchMirrorTargetRuns
} from './research-mirror-supervisor'
import {
  preflightMirrorRun,
  uploadMirrorRun,
  type ResearchMirrorTargetDeps
} from './research-mirror-target'
import { mirrorRunStatus, readMirrorRun } from './research-mirror-target-status'
import { mirrorExecArgsRefusal } from './research-mirror-target-launch'

const folders: string[] = []
afterEach(() => {
  folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true }))
})

async function target() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'aster-mirror-target-')))
  folders.push(root)
  const base = join(root, 'scratch')
  mkdirSync(base)
  const store = createResearchMirrorStore(() => join(root, 'research-mirrors.json'))
  const mirror: ResearchMirrorRecord = {
    role: 'target',
    id: 'mir_abcdefghijkl',
    createdAt: '2026-12-14T10:00:00.000Z',
    project: { name: 'paper', homePath: '/home/me/paper' },
    home: { label: 'A' },
    target: { label: 'B' },
    base,
    datasets: {},
    env: {},
    maxGpus: 2,
    maxHours: 4,
    peerDeviceId: 'peer-a'
  }
  await store.update(() => [mirror])
  const deps: ResearchMirrorTargetDeps = {
    now: () => new Date(),
    store,
    runs: createResearchMirrorTargetRuns(() => join(root, 'runs.json')),
    processes: createResearchMirrorProcesses(),
    ops: createLocalHostOps('B'),
    sample: async () => sample(),
    harness: () => null
  }
  return { root, base, deps }
}

const upload = (runId: string, offset = 0, data = 'aGVsbG8=') => ({
  mirrorId: 'mir_abcdefghijkl',
  runId,
  file: 'bundle' as const,
  offset,
  data
})

describe('what the target refuses', () => {
  it('a mirror that is not registered here, or was revoked', async () => {
    const { deps } = await target()
    await expect(
      uploadMirrorRun(deps, { ...upload('run-1'), mirrorId: 'mir_zzzzzzzzzzzz' }, 'peer-a')
    ).rejects.toThrow(/no mirror mir_zzzzzzzzzzzz/)
  })

  it('a caller that is not the server the mirror was registered for', async () => {
    const { deps } = await target()
    await expect(uploadMirrorRun(deps, upload('run-1'), 'someone-else')).rejects.toThrow(
      /registered for another server/
    )
    await expect(uploadMirrorRun(deps, upload('run-1'), undefined)).rejects.toThrow(
      /registered for another server/
    )
  })

  it('a replayed first piece, and pieces out of order', async () => {
    const { deps } = await target()
    expect(await uploadMirrorRun(deps, upload('run-1'), 'peer-a')).toEqual({ size: 5 })
    await expect(uploadMirrorRun(deps, upload('run-1'), 'peer-a')).rejects.toThrow(/already sent/)
    await expect(uploadMirrorRun(deps, upload('run-1', 99), 'peer-a')).rejects.toThrow(
      /out of order/
    )
    expect(await uploadMirrorRun(deps, upload('run-1', 5), 'peer-a')).toEqual({ size: 10 })
  })

  it('a run folder someone replaced with a link out of the mirror', async () => {
    const { root, base, deps } = await target()
    const outside = join(root, 'outside')
    mkdirSync(outside)
    mkdirSync(join(base, '.aster-remote', 'paper'), { recursive: true })
    symlinkSync(outside, join(base, '.aster-remote', 'paper', 'run-2'))
    await expect(uploadMirrorRun(deps, upload('run-2', 5), 'peer-a')).rejects.toThrow(
      /outside this mirror's folder/
    )
    // The project folder itself as a link out is refused before anything is written.
    rmSync(join(base, '.aster-remote'), { recursive: true })
    mkdirSync(join(base, '.aster-remote'))
    symlinkSync(outside, join(base, '.aster-remote', 'paper'))
    await expect(uploadMirrorRun(deps, upload('run-3'), 'peer-a')).rejects.toThrow(
      /outside this mirror's folder/
    )
  })

  it('paths with .. or outside the repository, in the launch spec itself', () => {
    const spec = {
      runId: 'run-1',
      experiment: 'lora',
      name: 'x',
      argv: ['true'],
      cwd: '',
      projectSubdir: '',
      execArgs: [],
      gpus: 0,
      timeLimit: '10',
      data: [],
      commit: 'abcdef1',
      dirty: false
    }
    expect(researchMirrorLaunchSpecSchema.safeParse(spec).success).toBe(true)
    for (const cwd of ['../x', 'a/../../b', '/etc', 'a\\..\\b']) {
      expect(researchMirrorLaunchSpecSchema.safeParse({ ...spec, cwd }).success).toBe(false)
    }
    expect(researchMirrorLaunchSpecSchema.safeParse({ ...spec, runId: '../x' }).success).toBe(false)
  })

  it('run exec options other than the known ones, and config files outside the repository', () => {
    expect(
      mirrorExecArgsRefusal(['--config', 'conf/a.json', '--metric-def', 'loss:minimize'])
    ).toBe(null)
    expect(mirrorExecArgsRefusal(['--project', '/etc'])).toMatch(/not an option/)
    expect(mirrorExecArgsRefusal(['--config', '../../etc/passwd'])).toMatch(/inside the repository/)
    expect(mirrorExecArgsRefusal(['--config', '/etc/passwd'])).toMatch(/inside the repository/)
    expect(mirrorExecArgsRefusal(['--config'])).toMatch(/unexpected shape/)
  })

  it('resolves links before it decides a path is inside', async () => {
    const { root, base } = await target()
    expect(isInsideBase(`${base}/x/../../etc`, base)).toBe(false)
    expect(isInsideBase(`${base}-other/x`, base)).toBe(false)
    symlinkSync(root, join(base, 'up'))
    await expect(assertResolvedInsideBase(join(base, 'up', 'secret'), base)).rejects.toThrow(
      /outside/
    )
    await expect(assertResolvedInsideBase(join(base, 'new', 'deeper'), base)).resolves.toBe(
      join(base, 'new', 'deeper')
    )
  })

  it('limits set at registration, and a server without a harness', async () => {
    const { deps } = await target()
    const ops = {
      ...deps.ops,
      exec: async () => ({ ok: true as const, stdout: '' })
    }
    const preflight = await preflightMirrorRun(
      { ...deps, ops },
      { mirrorId: 'mir_abcdefghijkl', gpus: 3, timeLimit: '5:00:00', data: ['imagenet'] },
      'peer-a'
    )
    expect(preflight.refusals.join('\n')).toMatch(/at most 2 GPUs/)
    expect(preflight.refusals.join('\n')).toMatch(/at most 4 h/)
    expect(preflight.refusals.join('\n')).toMatch(/"imagenet" is not registered/)
    expect(preflight.refusals.join('\n')).toMatch(/no research harness/)
  })

  it('status and reads of a Run that was never started here', async () => {
    const { deps } = await target()
    await expect(
      mirrorRunStatus(deps, { mirrorId: 'mir_abcdefghijkl', runId: 'run-9' }, 'peer-a')
    ).rejects.toThrow(/never started/)
    await expect(
      readMirrorRun(
        deps,
        { mirrorId: 'mir_abcdefghijkl', runId: 'run-9', file: 'log', offset: 0, length: 10 },
        'peer-a'
      )
    ).rejects.toThrow(/never started/)
  })
})

describe('a detached Run under the target’s supervision', () => {
  it('outlives the runtime that started it, and a reused pid is not taken for it', async () => {
    const { root } = await target()
    const script = join(root, 'launch.sh')
    writeFileSync(script, `sleep 1\necho 0 > ${join(root, 'exit.code')}\n`)
    const exits: (number | null)[] = []
    const pid = await createResearchMirrorProcesses().start({
      script,
      cwd: root,
      log: join(root, 'launch.log'),
      onExit: (code) => exits.push(code)
    })
    // A runtime that restarted knows it only by pid and script.
    const restarted = createResearchMirrorProcesses()
    expect(await restarted.isRunning(pid, script)).toBe(true)
    expect(await restarted.isRunning(pid, join(root, 'other.sh'))).toBe(false)
    await expect.poll(() => restarted.isRunning(pid, script), { timeout: 10_000 }).toBe(false)
    expect(exits).toEqual([0])
  })
})
