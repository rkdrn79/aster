// The person's two answers to a closed chat's waiting results, through the real chat host and the
// real watch store: reopen that chat (as their own reopen does) and send there, or let the chat
// they are in take over. Agents never get to make either.

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RESEARCH_RECORD_CHANGED_CODE } from '../../shared/research/research-inbox'
import {
  researchRunWatchDocumentSchema,
  type ResearchWatch
} from '../../shared/research/research-run-watch'
import {
  groupResearchParkedWatches,
  researchParkedGroupRecord,
  researchParkedWatchInput
} from '../../shared/research/research-watch-parked'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from '../native-chat/agent-session-wire/structured-agent-session-queued-message-rig.test-fixture'
import { HOST_TEST_SESSION as SESSION } from '../native-chat/agent-session-wire/structured-agent-session-host-test-data'
import { setStructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-registry'
import { researchContentHash } from './attention/research-decision-binding'
import {
  decideParkedResearchWatches,
  type ResearchWatchParkedRuntime
} from './research-watch-owner-decision'
import { chatJobWatch, chatOwner, sweepOf, watchEvent } from './research-watch-parked.test-support'

const fixture = vi.hoisted(() => ({ directory: '' }))
vi.mock('../persistence/loading-store/user-data-path', () => ({
  getCanonicalUserDataPath: () => fixture.directory
}))
vi.mock('./research-project-files', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveResearchProjectRoot: async () => ({ path: '/srv/lab/project' })
}))
vi.mock('./graph/research-graph-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  researchGraphProject: async () => '/srv/lab/project'
}))

const WORKTREE = 'id:repo-1::/srv/lab/project'
const CLOSED_CHAT_JOBS = ['1501', '1502', '1503']

let rig: QueuedMessageTestRig
const published: string[] = []

const runtime: ResearchWatchParkedRuntime = {
  resolveRuntimeFileTarget: () => Promise.reject(new Error('not used: the project is mocked')),
  requireStore: () => {
    throw new Error('not used: the project is mocked')
  },
  publishStructuredAgentSessionTab: async ({ sessionId }) => {
    published.push(sessionId)
    await rig.host.setSessionTabVisibility(sessionId, true)
  },
  ensureStructuredAgentSessionHost: async () => undefined
}

async function storeWatches(watches: ResearchWatch[]): Promise<void> {
  await mkdir(join(fixture.directory, 'research'), { recursive: true })
  await writeFile(
    join(fixture.directory, 'research', 'run-watches.json'),
    JSON.stringify({ schemaVersion: 1, revision: 1, watches })
  )
}

async function stored(): Promise<ResearchWatch[]> {
  const content = await readFile(join(fixture.directory, 'research', 'run-watches.json'), 'utf8')
  return researchRunWatchDocumentSchema.parse(JSON.parse(content)).watches
}

/** The closed chat's sweep, parked, and one of its jobs still running. */
function closedChatWatches(owner: string): ResearchWatch[] {
  const sweep = sweepOf('s-ablation1', 3)
  return [
    ...CLOSED_CHAT_JOBS.map((jobId) =>
      chatJobWatch({
        jobId,
        owner: chatOwner(owner),
        sweep,
        fired: [watchEvent({ state: 'parked', notifiedMs: 0 })]
      })
    ),
    chatJobWatch({ jobId: '1600', owner: chatOwner(owner), running: true })
  ]
}

beforeEach(async () => {
  fixture.directory = await mkdtemp(join(tmpdir(), 'aster-watch-owner-'))
  published.length = 0
  rig = await createQueuedMessageTestRig()
  setStructuredAgentSessionHost(rig.host)
})

afterEach(async () => {
  setStructuredAgentSessionHost(null)
  await rig.dispose()
  await rm(fixture.directory, { recursive: true, force: true })
})

describe('the person’s answer to a closed chat’s waiting results', () => {
  it('refuses this host’s own CLI and a caller with no identity, and changes nothing', async () => {
    await storeWatches(closedChatWatches(SESSION))
    const before = await stored()
    for (const caller of [{ kind: 'local-cli' as const }, undefined]) {
      await expect(
        decideParkedResearchWatches(caller, runtime, {
          worktree: WORKTREE,
          owner: SESSION,
          action: 'reopen'
        })
      ).rejects.toThrow('the person’s decision')
    }
    expect(await stored()).toEqual(before)
    expect(published).toEqual([])
  })

  it('reopens the closed chat the way the person’s own reopen does, then sends its results there', async () => {
    await rig.store.setSessionTabVisibility(SESSION, false)
    await storeWatches(closedChatWatches(SESSION))
    const decision = await decideParkedResearchWatches({ kind: 'desktop' }, runtime, {
      worktree: WORKTREE,
      owner: SESSION,
      action: 'reopen'
    })
    expect(decision).toMatchObject({ ok: true, action: 'reopen', released: 3, sessionId: SESSION })
    expect(published).toEqual([SESSION])
    expect(rig.store.getVisibleSessionTabIndex().sessionIds).toContain(SESSION)
    const after = await stored()
    expect(after.slice(0, 3).map((watch) => watch.fired[0].delivery)).toEqual(
      Array(3).fill(expect.objectContaining({ state: 'pending', released: true, parked: null }))
    )
    // Still the same chat's watches.
    expect(after.every((watch) => watch.owner?.agentSessionId === SESSION)).toBe(true)
  })

  it('lets the chat the person is in take over, with what the closed chat said last', async () => {
    const closed = 'session-closed1'
    await storeWatches(closedChatWatches(closed))
    const decision = await decideParkedResearchWatches(
      { kind: 'paired-device', deviceId: 'desktop-2' },
      runtime,
      { worktree: WORKTREE, owner: closed, action: 'takeover', to: SESSION }
    )
    expect(decision).toMatchObject({
      action: 'takeover',
      moved: 4,
      released: 3,
      sessionId: SESSION
    })
    expect(published).toEqual([])
    const after = await stored()
    expect(after.map((watch) => watch.owner?.agentSessionId)).toEqual(Array(4).fill(SESSION))
    expect(after.filter((watch) => watch.handover)).toEqual([
      expect.objectContaining({
        handover: expect.objectContaining({ fromSessionId: closed, fromChat: null })
      })
    ])
  })

  it('refuses a takeover by the closed chat itself or by no chat', async () => {
    await storeWatches(closedChatWatches(SESSION))
    for (const to of [undefined, SESSION, 'session-unknown']) {
      await expect(
        decideParkedResearchWatches({ kind: 'desktop' }, runtime, {
          worktree: WORKTREE,
          owner: SESSION,
          action: 'takeover',
          to
        })
      ).resolves.toMatchObject({ ok: false, reason: 'no-target' })
    }
  })

  it('says the closed chat cannot be reopened when its host no longer has it', async () => {
    await storeWatches(closedChatWatches('session-gone1'))
    await expect(
      decideParkedResearchWatches({ kind: 'desktop' }, runtime, {
        worktree: WORKTREE,
        owner: 'session-gone1',
        action: 'reopen'
      })
    ).resolves.toMatchObject({ ok: false, reason: 'chat-gone' })
    expect(published).toEqual([])
    expect((await stored()).map((watch) => watch.fired[0]?.delivery.state)).toEqual([
      'parked',
      'parked',
      'parked',
      undefined
    ])
  })

  it('refuses a decision on results that changed since the person saw them', async () => {
    const watches = closedChatWatches('session-closed1')
    await storeWatches(watches)
    const [group] = groupResearchParkedWatches(watches.map(researchParkedWatchInput))
    const seen = researchContentHash(researchParkedGroupRecord(group))
    // One more job parked after the person looked.
    await storeWatches([
      ...watches,
      chatJobWatch({
        jobId: '1700',
        owner: chatOwner('session-closed1'),
        fired: [watchEvent({ state: 'parked' })]
      })
    ])
    await expect(
      decideParkedResearchWatches({ kind: 'desktop' }, runtime, {
        worktree: WORKTREE,
        owner: 'session-closed1',
        action: 'takeover',
        to: SESSION,
        expectedHash: seen
      })
    ).rejects.toMatchObject({ code: RESEARCH_RECORD_CHANGED_CODE })
  })

  it('says so when nothing waits for that chat any more', async () => {
    await storeWatches([chatJobWatch({ jobId: '1600', owner: chatOwner(SESSION), running: true })])
    await expect(
      decideParkedResearchWatches({ kind: 'desktop' }, runtime, {
        worktree: WORKTREE,
        owner: SESSION,
        action: 'reopen'
      })
    ).resolves.toMatchObject({ ok: false, reason: 'nothing-waiting' })
  })
})
