// One watch per chat, job and conditions, through the real create path, fake SLURM tools and a
// real store: an agent that is nudged into `research watch` again, or asks for a sweep over jobs it
// already watches, must not be woken twice for one end.

import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  researchRunWatchDocumentSchema,
  type ResearchJobWatch,
  type ResearchRunWatchDocument,
  type ResearchWatch
} from '../../shared/research/research-run-watch'
import type { ResearchWatchRuntime } from './research-run-watch-delivery'
import { cancelDuplicateActiveWatches } from './research-watch-duplicate-cleanup'
import { at, chatJobWatch, chatOwner, HOUR, sweepOf } from './research-watch-parked.test-support'

const fixture = vi.hoisted(() => ({ directory: '' }))
vi.mock('../persistence/loading-store/user-data-path', () => ({
  getCanonicalUserDataPath: () => fixture.directory
}))

const runtime: ResearchWatchRuntime = {
  getTerminalAgentStatus: async () => ({ isRunningAgent: true, status: 'idle' }),
  waitForTerminal: async () => ({ satisfied: true }),
  sendTerminalAgentPrompt: async () => ({ accepted: true }),
  resolveTerminalPane: () => ({ handle: 'term_1' }),
  dispatchPluginNotification: async () => ({ delivered: true })
}

const CHAT = { agentSessionId: 'session-alpha' }
const OTHER_CHAT = { agentSessionId: 'session-beta1' }
const ids = ['1537', '1538', '1539']

let slurm = ''
let originalPath: string | undefined

async function installFakeSlurm(): Promise<void> {
  const bin = join(slurm, 'bin')
  await mkdir(bin, { recursive: true })
  const tools: Record<string, string> = {
    scontrol: `grep "^JobId=$4 " "${slurm}/scontrol" || true`,
    sacct: `printf '%s\\n' ${ids.map((id) => `'${id}|RUNNING|0:0|2026-12-01T00:00:00|Unknown|00:01:00'`).join(' ')}`,
    squeue: 'true'
  }
  for (const [name, body] of Object.entries(tools)) {
    await writeFile(join(bin, name), `#!/bin/sh\n${body}\n`)
    await chmod(join(bin, name), 0o755)
  }
  await writeFile(
    join(slurm, 'scontrol'),
    `${ids
      .map(
        (id) =>
          `JobId=${id} JobName=score-${id} UserId=me(1) JobState=RUNNING Reason=None WorkDir=${slurm}`
      )
      .join('\n')}\n`
  )
  originalPath = process.env.PATH
  process.env.PATH = `${bin}${delimiter}${process.env.PATH ?? ''}`
}

const started: { runResearchRunWatchPass: () => Promise<void> }[] = []

async function api() {
  const service = await import('./research-run-watch-service')
  service.startResearchRunWatchService(() => runtime)
  started.push(service)
  return import('./research-run-agent-api')
}

async function stored() {
  const content = await readFile(join(fixture.directory, 'research', 'run-watches.json'), 'utf8')
  return researchRunWatchDocumentSchema.parse(JSON.parse(content)).watches
}

const describePosix = describe.skipIf(process.platform === 'win32')

beforeEach(async () => {
  fixture.directory = await mkdtemp(join(tmpdir(), 'aster-dedupe-data-'))
  slurm = await mkdtemp(join(tmpdir(), 'aster-dedupe-slurm-'))
  await installFakeSlurm()
  vi.resetModules()
})

afterEach(async () => {
  await Promise.all(started.splice(0).map((service) => service.runResearchRunWatchPass()))
  process.env.PATH = originalPath
  await rm(fixture.directory, { recursive: true, force: true })
  await rm(slurm, { recursive: true, force: true })
})

describePosix('creating a watch the same chat already has', () => {
  it('answers the existing watch when the nudge’s command runs again', async () => {
    const { createResearchRunWatch } = await api()
    const first = await createResearchRunWatch({ job: '1537', on: ['exit'], owner: CHAT })
    const again = await createResearchRunWatch({ job: '1537', on: ['exit'], owner: CHAT })
    expect(first.reused).toBeUndefined()
    expect(again).toMatchObject({ reused: true, watch: { id: first.watch.id } })
    expect(await stored()).toHaveLength(1)
  })

  it('keeps a watch per chat, and per set of conditions', async () => {
    const { createResearchRunWatch } = await api()
    await createResearchRunWatch({ job: '1537', on: ['exit'], owner: CHAT })
    const other = await createResearchRunWatch({ job: '1537', on: ['exit'], owner: OTHER_CHAT })
    const failedOnly = await createResearchRunWatch({ job: '1537', on: ['failed'], owner: CHAT })
    expect(other.reused).toBeUndefined()
    expect(failedOnly.reused).toBeUndefined()
    expect(await stored()).toHaveLength(3)
  })

  it('answers a sweep member for a plain watch on a job the chat’s sweep already covers', async () => {
    const { createResearchRunWatch } = await api()
    const sweep = await createResearchRunWatch({
      job: ids.join(','),
      on: ['all-exit'],
      owner: CHAT
    })
    const plain = await createResearchRunWatch({ job: '1538', on: ['exit'], owner: CHAT })
    expect(plain).toMatchObject({ reused: true, watch: { id: sweep.sweep?.members[1].id } })
    expect(await stored()).toHaveLength(3)
  })

  it('answers the same sweep again, and a new sweep replaces the chat’s plain end-only watches', async () => {
    const { createResearchRunWatch } = await api()
    const plainOwn = await createResearchRunWatch({ job: '1537', on: ['exit'], owner: CHAT })
    const plainOther = await createResearchRunWatch({
      job: '1537',
      on: ['exit'],
      owner: OTHER_CHAT
    })
    const sweep = await createResearchRunWatch({
      job: ids.join(','),
      on: ['all-exit'],
      owner: CHAT
    })
    expect(sweep.replaced).toEqual([plainOwn.watch.id])
    const again = await createResearchRunWatch({
      job: ids.join(','),
      on: ['all-exit'],
      owner: CHAT
    })
    expect(again).toMatchObject({ reused: true, sweep: { id: sweep.sweep?.id } })
    const watches = await stored()
    expect(watches).toHaveLength(5)
    expect(watches.find((watch) => watch.id === plainOwn.watch.id)?.state).toBe('cancelled')
    expect(watches.find((watch) => watch.id === plainOther.watch.id)?.state).toBe('active')
  })
})

describe('duplicate watches an older build let a chat make', () => {
  const owner = chatOwner('session-alpha')
  function copy(
    id: string,
    createdMs: number,
    extra: Partial<ResearchJobWatch> = {}
  ): ResearchJobWatch {
    return {
      ...chatJobWatch({ jobId: '1537', owner, running: true }),
      id,
      createdAt: at(createdMs),
      ...extra
    }
  }
  const document = (watches: ResearchWatch[]): ResearchRunWatchDocument => ({
    schemaVersion: 1,
    revision: 3,
    watches
  })
  const NOW = new Date(at(0))

  it('keeps the oldest active one and cancels the rest, saying which they duplicated', () => {
    const watches = [
      copy('w-job1537b', -2 * HOUR),
      copy('w-job1537a', -3 * HOUR),
      // A sweep member on the same job for its end alone is the same request.
      copy('w-job1537c', -HOUR, { sweep: sweepOf('s-ablation1', 2) }),
      // Another chat, other conditions and an ended watch are left alone.
      copy('w-job1537d', -HOUR, { owner: chatOwner('session-beta1') }),
      copy('w-job1537e', -HOUR, { conditions: ['failed'] }),
      copy('w-job1537f', -4 * HOUR, { state: 'done', endedAt: at(-HOUR) })
    ]
    const cleaned = cancelDuplicateActiveWatches(document(watches), NOW)
    expect(cleaned.cancelled).toBe(2)
    expect(
      cleaned.document.watches.map(({ id, state, cancelledReason }) => [
        id,
        state,
        cancelledReason ?? null
      ])
    ).toEqual([
      ['w-job1537b', 'cancelled', 'duplicate of w-job1537a'],
      ['w-job1537a', 'active', null],
      ['w-job1537c', 'cancelled', 'duplicate of w-job1537a'],
      ['w-job1537d', 'active', null],
      ['w-job1537e', 'active', null],
      ['w-job1537f', 'done', null]
    ])
    expect(cleaned.document.watches[0].endedAt).toBe(NOW.toISOString())
    const again = cancelDuplicateActiveWatches(cleaned.document, new Date(at(HOUR)))
    expect(again).toEqual({ document: cleaned.document, cancelled: 0 })
  })

  it('cleans the store once when it is first read, and a later load changes nothing', async () => {
    await mkdir(join(fixture.directory, 'research'), { recursive: true })
    const file = join(fixture.directory, 'research', 'run-watches.json')
    await writeFile(
      file,
      JSON.stringify(document([copy('w-job1537a', -3 * HOUR), copy('w-job1537b', -2 * HOUR)]))
    )
    const first = await import('./research-run-watch-store')
    const loaded = await first.readResearchRunWatches()
    expect(loaded.watches.map((watch) => watch.state)).toEqual(['active', 'cancelled'])
    expect(loaded.watches[1].cancelledReason).toBe('duplicate of w-job1537a')
    const written = await readFile(file, 'utf8')
    vi.resetModules()
    const second = await import('./research-run-watch-store')
    expect(await second.readResearchRunWatches()).toEqual(loaded)
    expect(await readFile(file, 'utf8')).toBe(written)
  })
})
