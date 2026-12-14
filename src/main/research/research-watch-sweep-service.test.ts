// Sweeps and downtime through the real watch service, with fake SLURM tools and a real store.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { researchRunWatchDocumentSchema } from '../../shared/research/research-run-watch'
import type { ResearchWatchRuntime } from './research-run-watch-delivery'

const fixture = vi.hoisted(() => ({ directory: '' }))
vi.mock('../persistence/loading-store/user-data-path', () => ({
  getCanonicalUserDataPath: () => fixture.directory
}))

const prompts: { handle: string; text: string }[] = []
const notifications: { title: string; body?: string }[] = []

const runtime: ResearchWatchRuntime = {
  getTerminalAgentStatus: async () => ({ isRunningAgent: true, status: 'idle' }),
  waitForTerminal: async () => ({ satisfied: true }),
  sendTerminalAgentPrompt: async (handle, text, options) => {
    await options.beforeWrite?.('pty-1')
    prompts.push({ handle, text })
    return { accepted: true }
  },
  resolveTerminalPane: () => ({ handle: 'term_1' }),
  dispatchPluginNotification: async ({ title, body }) => {
    notifications.push({ title, body })
    return { delivered: true }
  }
}

let slurm = ''
let originalPath: string | undefined
const OWNER = { terminalHandle: 'term_1', paneKey: 'tab:leaf' }

/** Fake SLURM: scontrol answers per job id from one file, sacct lists every job in another. */
async function installFakeSlurm(): Promise<void> {
  const bin = join(slurm, 'bin')
  await mkdir(bin, { recursive: true })
  const tools: Record<string, string> = {
    scontrol: `grep "^JobId=$4 " "${slurm}/scontrol" || true`,
    sacct: `cat "${slurm}/sacct"`,
    squeue: `cat "${slurm}/squeue" 2>/dev/null || true`
  }
  for (const [name, body] of Object.entries(tools)) {
    await writeFile(join(bin, name), `#!/bin/sh\n${body}\n`)
    await chmod(join(bin, name), 0o755)
  }
  originalPath = process.env.PATH
  process.env.PATH = `${bin}${delimiter}${process.env.PATH ?? ''}`
}

const ids = ['4242', '4243', '4244']

async function setJobs(states: Record<string, 'RUNNING' | 'COMPLETED' | 'FAILED'>): Promise<void> {
  const lines = Object.entries(states).map(([id, state]) =>
    state === 'RUNNING'
      ? `${id}|RUNNING|0:0|2026-12-01T00:00:00|Unknown|00:01:00`
      : `${id}|${state}|${state === 'FAILED' ? '1:0' : '0:0'}|2026-12-01T00:00:00|2026-12-01T01:02:03|01:02:03`
  )
  await writeFile(join(slurm, 'sacct'), `${lines.join('\n')}\n`)
  await writeFile(join(slurm, 'squeue'), '')
}

const describePosix = describe.skipIf(process.platform === 'win32')

beforeEach(async () => {
  fixture.directory = await mkdtemp(join(tmpdir(), 'aster-sweep-data-'))
  slurm = await mkdtemp(join(tmpdir(), 'aster-sweep-slurm-'))
  await installFakeSlurm()
  await writeFile(
    join(slurm, 'scontrol'),
    `${ids
      .map(
        (id) =>
          `JobId=${id} JobName=train-${id} UserId=me(1) JobState=RUNNING Reason=None WorkDir=${slurm}`
      )
      .join('\n')}\n`
  )
  await setJobs({ '4242': 'RUNNING', '4243': 'RUNNING', '4244': 'RUNNING' })
  prompts.length = 0
  notifications.length = 0
  vi.resetModules()
})

afterEach(async () => {
  // A pass a test started and did not await must not run on into the next test's files.
  await Promise.all(started.splice(0).map((service) => service.runResearchRunWatchPass()))
  process.env.PATH = originalPath
  await rm(fixture.directory, { recursive: true, force: true })
  await rm(slurm, { recursive: true, force: true })
})

const started: { runResearchRunWatchPass: () => Promise<void> }[] = []

async function modules(mode?: 'immediate') {
  const service = await import('./research-run-watch-service')
  const api = await import('./research-run-agent-api')
  service.startResearchRunWatchService(() => runtime, { getWakeMode: () => mode })
  started.push(service)
  return { service, api }
}

async function stored() {
  const content = await readFile(join(fixture.directory, 'research', 'run-watches.json'), 'utf8')
  return researchRunWatchDocumentSchema.parse(JSON.parse(content)).watches
}

describePosix('research watch sweeps', () => {
  it('watches several jobs under one sweep and wakes the agent once when all ended', async () => {
    const { service, api } = await modules()
    const created = await api.createResearchRunWatch({
      job: '4242,4243,4244',
      on: ['all-exit'],
      owner: OWNER
    })
    expect(created.sweep).toMatchObject({ until: ['all-exit'] })
    expect(created.sweep?.members.map((member) => member.job?.jobId)).toEqual(ids)
    expect(created.sweep?.members.every((member) => member.sweep?.id === created.sweep?.id)).toBe(
      true
    )
    expect(created.watch.id).toBe(created.sweep?.members[0].id)
    expect((await stored()).map((watch) => watch.conditions)).toEqual([
      ['exit'],
      ['exit'],
      ['exit']
    ])

    await service.runResearchRunWatchPass()
    await setJobs({ '4242': 'COMPLETED', '4243': 'FAILED', '4244': 'RUNNING' })
    await service.runResearchRunWatchPass()
    // Two members ended; the sweep keeps waiting and does not bother the person or the agent.
    expect(prompts).toEqual([])
    expect(notifications).toEqual([])

    await setJobs({ '4242': 'COMPLETED', '4243': 'FAILED', '4244': 'COMPLETED' })
    await service.runResearchRunWatchPass()
    await service.runResearchRunWatchPass()
    expect(prompts).toHaveLength(1)
    expect(prompts[0].text).toContain(
      `[Aster research watch sweep ${created.sweep?.id}] all 3 ended:`
    )
    expect(prompts[0].text).toContain('SLURM job 4243 (train-4243): FAILED, exit 1')
    expect(notifications.map(({ title }) => title)).toEqual([
      `Sweep ${created.sweep?.id}: all 3 ended`
    ])
    expect(
      (await stored()).flatMap((watch) => watch.fired.map((event) => event.delivery.state))
    ).toEqual(['delivered', 'delivered', 'delivered'])
  })

  it('refuses several targets without a sweep word, and an unknown job before saving any', async () => {
    const { api } = await modules()
    await expect(
      api.createResearchRunWatch({ job: '4242,4243', on: ['exit'], owner: OWNER })
    ).rejects.toThrow('2 targets need --on all-exit')
    await expect(
      api.createResearchRunWatch({ job: '4242,9999', on: ['all-exit'], owner: OWNER })
    ).rejects.toThrow('Job 9999')
    await expect(
      api.createResearchRunWatch({ job: '4242', on: ['all-exit', 'failed'], owner: OWNER })
    ).rejects.toThrow('A sweep takes only')
    expect((await api.listResearchRunWatches({ all: true })).watches).toHaveLength(0)
  })

  it('treats one target with a sweep word as a plain watch on its end', async () => {
    const { api } = await modules()
    const created = await api.createResearchRunWatch({
      job: '4242',
      on: ['any-exit'],
      owner: OWNER
    })
    expect(created.sweep).toBeUndefined()
    expect(created.watch.conditions).toEqual(['exit'])
    expect(created.watch.sweep).toBeNull()
  })

  it('cancels every member by the sweep id', async () => {
    const { api } = await modules()
    const created = await api.createResearchRunWatch({
      job: '4242,4243',
      on: ['any-exit'],
      owner: OWNER
    })
    await api.cancelResearchRunWatch({ id: created.sweep!.id })
    expect((await stored()).map((watch) => watch.state)).toEqual(['cancelled', 'cancelled'])
  })
})

describePosix('research watches after downtime', () => {
  it('holds what ended while Aster was away, notifies once, and wakes on request', async () => {
    // An agent's watch exists; Aster then closes, and the job fails while it is away.
    const outgoing = await modules()
    await outgoing.api.createResearchRunWatch({ job: '4242', on: ['exit'], owner: OWNER })
    await outgoing.service.runResearchRunWatchPass()
    await writeFile(
      join(fixture.directory, 'research', 'run-watches.heartbeat'),
      `${new Date(Date.now() - 60 * 60_000).toISOString()}\n`
    )
    await setJobs({ '4242': 'FAILED', '4243': 'RUNNING', '4244': 'RUNNING' })
    vi.resetModules()
    const { service, api } = await modules()
    await service.runResearchRunWatchPass()
    await service.runResearchRunWatchPass()
    expect(prompts).toEqual([])
    expect(notifications.map(({ title }) => title)).toEqual([
      'Watch events held while Aster was away'
    ])
    const listed = (await api.listResearchRunWatches({ all: true })).watches
    expect(listed[0].fired[0].delivery.state).toBe('held')

    await expect(api.wakeResearchWatches({ id: 'w-nothing1' })).rejects.toThrow('No watch')
    await expect(api.wakeResearchWatches({})).rejects.toThrow('Pass a watch or sweep id')
    expect(await api.wakeResearchWatches({ all: true })).toEqual({ released: 1 })
    expect(prompts).toHaveLength(1)
    expect(prompts[0].text).toContain('SLURM job 4242 (train-4242): FAILED, exit 1')
    expect((await stored())[0].fired[0].delivery.state).toBe('delivered')
    // Nothing is held any more.
    expect(await api.wakeResearchWatches({ all: true })).toEqual({ released: 0 })
  })

  it('does not hold anything when Aster kept running', async () => {
    const { service, api } = await modules()
    await api.createResearchRunWatch({ job: '4242', on: ['exit'], owner: OWNER })
    await service.runResearchRunWatchPass()
    await setJobs({ '4242': 'FAILED', '4243': 'RUNNING', '4244': 'RUNNING' })
    await service.runResearchRunWatchPass()
    expect(prompts).toHaveLength(1)
  })

  it('wakes what ended during downtime when the person chose to wake right away', async () => {
    const outgoing = await modules('immediate')
    await outgoing.api.createResearchRunWatch({ job: '4242', on: ['exit'], owner: OWNER })
    await outgoing.service.runResearchRunWatchPass()
    await writeFile(
      join(fixture.directory, 'research', 'run-watches.heartbeat'),
      `${new Date(Date.now() - 60 * 60_000).toISOString()}\n`
    )
    await setJobs({ '4242': 'FAILED', '4243': 'RUNNING', '4244': 'RUNNING' })
    vi.resetModules()
    const { service } = await modules('immediate')
    await service.runResearchRunWatchPass()
    expect(prompts).toHaveLength(1)
  })
})
