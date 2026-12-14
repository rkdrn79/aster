import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createLocalHostOps } from './research-host-ops'
import { readCompleteLines } from './research-remote-run-copy'
import { syncRemoteRun } from './research-remote-run-sync'
import type { ResearchRemoteActiveRun } from './research-remote-run-store'
import { makeWorld, withAnswers } from './research-remote-run.test-support'

const worlds: string[] = []
afterEach(() => {
  worlds.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

function setup(overrides: Partial<ResearchRemoteActiveRun> = {}) {
  const world = makeWorld()
  worlds.push(world.root)
  const homeDir = join(world.project, '.aster/experiments/lora/runs/run-1')
  const remoteRoot = join(world.root, 'beta', 'repo')
  const remoteDir = join(remoteRoot, '.aster/experiments/lora/runs/run-1')
  mkdirSync(homeDir, { recursive: true })
  mkdirSync(remoteDir, { recursive: true })
  writeFileSync(join(homeDir, 'metrics.jsonl'), '')
  writeFileSync(join(homeDir, 'train.log'), '')
  writeFileSync(
    join(homeDir, 'run.json'),
    JSON.stringify({
      schemaVersion: 1,
      execution: {
        state: 'running',
        reportedBy: 'manifest',
        observedAt: '2026-12-14T09:00:00.000Z'
      },
      launch: { startedAt: '2026-12-14T09:00:00.000Z', host: 'home' },
      remote: { server: 'Beta', phase: 'running' }
    })
  )
  const run: ResearchRemoteActiveRun = {
    homeTargetId: null,
    project: world.project,
    recordRoot: '.aster',
    experiment: 'lora',
    runId: 'run-1',
    server: 'Beta',
    targetId: 'ssh-beta',
    runDirectory: join(world.root, 'beta'),
    projectRoot: remoteRoot,
    launcher: 'detached',
    jobId: null,
    pid: 999_999_001,
    metricsOffset: 0,
    logOffset: 0,
    startedAt: '2026-12-14T09:00:00.000Z',
    goneCount: 0,
    settleCount: 0,
    lastError: null,
    ...overrides
  }
  const probes: string[] = []
  let alive = true
  const remote = withAnswers(createLocalHostOps('Beta'), (command) => {
    if (command.startsWith('if kill -0')) {
      probes.push(command)
      return alive ? 'alive\n' : 'dead\n'
    }
    return undefined
  })
  const deps = {
    now: () => new Date('2026-12-14T10:00:00.000Z'),
    homeOps: () => createLocalHostOps(),
    opsFor: () => remote
  }
  return {
    run,
    deps,
    setAlive: (value: boolean) => {
      alive = value
    },
    home: (name: string) => readFileSync(join(homeDir, name), 'utf8'),
    homeManifest: () => JSON.parse(readFileSync(join(homeDir, 'run.json'), 'utf8')),
    remoteWrite: (name: string, text: string) => writeFileSync(join(remoteDir, name), text),
    remoteAppend: (name: string, text: string) => appendFileSync(join(remoteDir, name), text),
    remoteDir,
    homeDir
  }
}

const running = (extra: object = {}) =>
  JSON.stringify({
    schemaVersion: 1,
    execution: { state: 'running', observedAt: '2026-12-14T09:30:00.000Z' },
    launch: { startedAt: '2026-12-14T09:01:00.000Z' },
    ...extra
  })

/** `process-exit` is what the harness writes when it saw the process end itself. */
const finished = (state: string, exitCode: number, evidence = 'process-exit') =>
  JSON.stringify({
    schemaVersion: 1,
    execution: { state, exitCode, observedAt: '2026-12-14T09:50:00.000Z', evidence },
    launch: {
      startedAt: '2026-12-14T09:01:00.000Z',
      finishedAt: '2026-12-14T09:50:00.000Z',
      durationMs: 2_940_000
    }
  })

describe('reading a file that is still being written', () => {
  it('returns whole lines only and resumes where it stopped', async () => {
    const s = setup()
    const ops = createLocalHostOps()
    const file = join(s.remoteDir, 'train.log')
    writeFileSync(file, 'one\ntwo\npart')
    const first = await readCompleteLines(ops, file, 0, 1000)
    expect(first.text).toBe('one\ntwo\n')
    appendFileSync(file, 'ial\nthree\n')
    const second = await readCompleteLines(ops, file, first.nextOffset, 1000)
    expect(second.text).toBe('partial\nthree\n')
    expect(second.nextOffset).toBe(Buffer.byteLength('one\ntwo\npartial\nthree\n'))
  })

  it('takes a single line longer than a whole pass, so it never stalls', async () => {
    const s = setup()
    const file = join(s.remoteDir, 'long.log')
    writeFileSync(file, 'x'.repeat(5000))
    const read = await readCompleteLines(createLocalHostOps(), file, 0, 1000)
    expect(read.text).toHaveLength(1000)
  })

  it('starts over from the top of a file that was rewritten shorter', async () => {
    const s = setup()
    const file = join(s.remoteDir, 'rewritten')
    writeFileSync(file, 'ab\n')
    const read = await readCompleteLines(createLocalHostOps(), file, 100, 1000)
    expect(read.nextOffset).toBe(0)
  })
})

describe('copying results back while the Run is going', () => {
  it('appends each new metric and log line once, and keeps the cursor', async () => {
    const s = setup()
    s.remoteWrite('run.json', running())
    s.remoteWrite('metrics.jsonl', '{"step":1}\n{"step":2')
    s.remoteWrite('train.log', 'epoch 1\n')
    const first = await syncRemoteRun(s.deps, s.run)
    expect(first.ended).toBe(false)
    expect(s.home('metrics.jsonl')).toBe('{"step":1}\n')
    expect(s.home('train.log')).toBe('epoch 1\n')

    s.remoteAppend('metrics.jsonl', '}\n')
    s.remoteAppend('train.log', 'epoch 2\n')
    const second = await syncRemoteRun(s.deps, first.run)
    expect(s.home('metrics.jsonl')).toBe('{"step":1}\n{"step":2}\n')
    expect(s.home('train.log')).toBe('epoch 1\nepoch 2\n')
    // Nothing new: nothing is appended again.
    await syncRemoteRun(s.deps, second.run)
    expect(s.home('metrics.jsonl')).toBe('{"step":1}\n{"step":2}\n')
  })

  it('keeps the home Run running with a fresh heartbeat and the remote start time', async () => {
    const s = setup()
    s.remoteWrite('run.json', running())
    await syncRemoteRun(s.deps, s.run)
    const home = s.homeManifest()
    expect(home.execution).toMatchObject({
      state: 'running',
      observedAt: '2026-12-14T10:00:00.000Z',
      source: 'aster-remote'
    })
    expect(home.launch.startedAt).toBe('2026-12-14T09:01:00.000Z')
    expect(home.remote).toMatchObject({ phase: 'running', syncedAt: '2026-12-14T10:00:00.000Z' })
  })

  it('skips a log far behind to its tail and says so, never flooding the home Run', async () => {
    const s = setup()
    s.remoteWrite('run.json', running())
    s.remoteWrite('train.log', `${'a'.repeat(99)}\n`.repeat(40_000))
    const result = await syncRemoteRun(s.deps, s.run)
    const log = s.home('train.log')
    expect(log.split('\n')[0]).toMatch(
      /^\[aster\] skipped \d+ KiB of the log; the full log stays on Beta$/
    )
    expect(Buffer.byteLength(log)).toBeLessThan(300 * 1024)
    expect(result.run.logOffset).toBeGreaterThan(3_000_000)
  })

  it('says queued while a SLURM job waits and no remote Run exists yet', async () => {
    const s = setup({ launcher: 'slurm', jobId: '77', pid: null })
    const remote = withAnswers(createLocalHostOps('Beta'), (command) =>
      command.startsWith('sacct')
        ? '77|PENDING|0:0|Unknown|Unknown|00:00:00\n@@aster-squeue\n77|PENDING|Resources\n'
        : undefined
    )
    const result = await syncRemoteRun({ ...s.deps, opsFor: () => remote }, s.run)
    expect(result.ended).toBe(false)
    const home = s.homeManifest()
    expect(home.remote.phase).toBe('queued')
    expect(home.job).toMatchObject({ jobId: '77', state: 'pending', host: 'Beta' })
  })
})

describe('a SLURM job that ended before the Run is copied home', () => {
  it('is not shown as ended until the Run is, so a watch cannot fire early', async () => {
    const s = setup({ launcher: 'slurm', jobId: '77', pid: null })
    s.remoteWrite('run.json', running())
    const remote = withAnswers(createLocalHostOps('Beta'), (command) =>
      command.startsWith('sacct')
        ? '77|COMPLETED|0:0|2026-12-14T09:00:00|2026-12-14T09:50:00|00:50:00\n@@aster-squeue\n'
        : undefined
    )
    const deps = { ...s.deps, opsFor: () => remote }
    // The exit is not in the Run's own run.json yet: the first pass waits and says running.
    const first = await syncRemoteRun(deps, s.run)
    expect(first.ended).toBe(false)
    expect(s.homeManifest().job).toMatchObject({ state: 'running', exitCode: null })
    s.remoteWrite('run.json', finished('succeeded', 0))
    s.remoteWrite('digest.json', '{}')
    s.remoteWrite('summary.json', '{}')
    const second = await syncRemoteRun(deps, first.run)
    expect(second.ended).toBe(true)
    expect(s.homeManifest().job).toMatchObject({ state: 'completed', exitCode: 0 })
  })
})

describe('when the Run ends', () => {
  it('writes the exit into the home Run only after the digest and summary are in place', async () => {
    const s = setup()
    s.remoteWrite('run.json', finished('succeeded', 0))
    s.remoteWrite('metrics.jsonl', '{"step":9}\n')
    // The harness wrote the exit but is still writing digest.json and summary.json.
    const waiting = await syncRemoteRun(s.deps, s.run)
    expect(waiting.ended).toBe(false)
    expect(waiting.run.settleCount).toBe(1)
    expect(s.homeManifest().execution.state).toBe('running')
    expect(s.home('metrics.jsonl')).toBe('{"step":9}\n')

    s.remoteWrite('digest.json', '{"errors":[]}')
    s.remoteWrite('summary.json', '{"state":"succeeded"}')
    mkdirSync(join(s.remoteDir, 'artifacts', 'ckpt'), { recursive: true })
    writeFileSync(join(s.remoteDir, 'artifacts', 'ckpt', 'best.pt'), 'weights')
    const done = await syncRemoteRun(s.deps, waiting.run)
    expect(done.ended).toBe(true)
    const home = s.homeManifest()
    expect(home.execution).toMatchObject({
      state: 'succeeded',
      exitCode: 0,
      source: 'aster-remote',
      evidence: 'process-exit'
    })
    expect(home.launch).toMatchObject({
      startedAt: '2026-12-14T09:01:00.000Z',
      finishedAt: '2026-12-14T09:50:00.000Z',
      durationMs: 2_940_000
    })
    expect(home.remote).toMatchObject({ phase: 'ended', error: null })
    expect(home.remote.artifacts).toEqual([`${s.remoteDir}/artifacts/ckpt/best.pt@Beta`])
    expect(s.home('digest.json')).toBe('{"errors":[]}')
    expect(s.home('summary.json')).toBe('{"state":"succeeded"}')
  })

  it('keeps an exit an agent reported with run finish as reported, never as a process exit', async () => {
    const s = setup({ settleCount: 4 })
    s.remoteWrite('run.json', finished('succeeded', 0, 'reported'))
    const done = await syncRemoteRun(s.deps, s.run)
    expect(done.ended).toBe(true)
    expect(s.homeManifest().execution).toMatchObject({
      state: 'succeeded',
      source: 'aster-remote',
      evidence: 'reported'
    })
    const bare = setup({ settleCount: 4 })
    bare.remoteWrite(
      'run.json',
      JSON.stringify({ schemaVersion: 1, execution: { state: 'succeeded', exitCode: 0 } })
    )
    await syncRemoteRun(bare.deps, bare.run)
    expect(bare.homeManifest().execution.evidence).toBe('reported')
  })

  it('does not wait for them once the harness is gone', async () => {
    const s = setup()
    s.setAlive(false)
    s.remoteWrite('run.json', finished('failed', 137))
    const done = await syncRemoteRun(s.deps, s.run)
    expect(done.ended).toBe(true)
    expect(s.homeManifest().execution).toMatchObject({ state: 'failed', exitCode: 137 })
  })

  it('gives up waiting for them after a few passes', async () => {
    const s = setup({ settleCount: 4 })
    s.remoteWrite('run.json', finished('succeeded', 0))
    const done = await syncRemoteRun(s.deps, s.run)
    expect(done.ended).toBe(true)
  })

  it('copies a cancelled Run home as cancelled', async () => {
    const s = setup()
    s.setAlive(false)
    s.remoteWrite('run.json', finished('cancelled', 143))
    await syncRemoteRun(s.deps, s.run)
    expect(s.homeManifest().execution.state).toBe('cancelled')
  })
})

describe('when the server or the home host cannot be reached', () => {
  it('throws, so the caller keeps the Run and tries again, and appends nothing twice', async () => {
    const s = setup()
    s.remoteWrite('run.json', running())
    s.remoteWrite('metrics.jsonl', '{"step":1}\n')
    const broken = {
      ...createLocalHostOps(),
      appendText: async () => {
        throw new Error('Could not append: This host is not connected.')
      }
    }
    await expect(syncRemoteRun({ ...s.deps, homeOps: () => broken }, s.run)).rejects.toThrow(
      /not connected/
    )
    // The cursor was not advanced by the failed pass, so the line is still to come.
    const retry = await syncRemoteRun(s.deps, s.run)
    expect(s.home('metrics.jsonl')).toBe('{"step":1}\n')
    expect(retry.run.metricsOffset).toBe(11)
  })
})
