// Why: research pushes reach a phone with the Mac closed (docs/ASTER-MAC-OFF.md D4). They say
// fixed words per kind (never an agent's text or a path), batch like watch wake-ups, and go only
// to paired phones.
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Repo } from '../../../shared/repo-types'
import type { ResearchInboxItem } from '../../../shared/research/research-inbox'
import { buildResearchInboxItem } from '../../research/attention/research-inbox-items'
import { RuntimeMobileNotificationController } from '../runtime-mobile-notification-controller'
import { createWebPushReceiver } from '../web-push/web-push-receiver.test-fixture'
import { generateVapidJwk, vapidKeysFromJwk } from '../web-push/web-push-vapid'
import type { PhoneNotifyMessage } from './phone-notify-messages'
import {
  PHONE_NOTIFY_RESEARCH_LIMITS,
  PhoneNotifyResearchBatcher,
  researchPushMessage,
  type PhoneNotifyResearchEntry
} from './phone-notify-research'
import { inboxItemPushEntry, runEndPushEntry } from './phone-notify-research-entries'
import { startPhoneNotifyResearch } from './phone-notify-research-wiring'
import { PhoneNotifyService } from './phone-notify-service'
import { PhoneNotifySubscriptionStore } from './phone-notify-subscription-store'

const WORKTREE = 'repo-1::/work/lora'
const REPOS: Pick<Repo, 'id' | 'path' | 'displayName'>[] = [
  { id: 'repo-1', path: '/work/lora', displayName: 'lora' }
]

/** An inbox item as the host builds it; its title is the record's own (agent) text. */
function item(
  kind: 'proposal' | 'graph-node' | 'held-job' = 'proposal',
  key = 'main/proposal-1'
): ResearchInboxItem {
  const target = { worktreeId: WORKTREE, projectName: 'lora' }
  const common = {
    key,
    title: 'Delete /data/private-run and retrain with the secret key',
    at: '2026-12-15T01:00:00.000Z',
    record: { key }
  }
  const built =
    kind === 'graph-node'
      ? buildResearchInboxItem('graph-node', target, { ...common, ref: { graph: 'g', node: key } })
      : kind === 'held-job'
        ? buildResearchInboxItem('held-job', target, {
            ...common,
            ref: { jobId: '4242', gpus: 8, server: null }
          })
        : buildResearchInboxItem('proposal', target, {
            ...common,
            ref: { experiment: 'main', proposal: 'proposal-1' }
          })
  if (!built) {
    throw new Error('item did not build')
  }
  return built
}

const RUN = {
  worktreeId: WORKTREE,
  experiment: 'main',
  experimentName: 'Main',
  run: 'seed-1',
  runName: 'seed 1',
  state: 'failed' as const
}

function batcher() {
  let now = Date.UTC(2026, 11, 15, 2, 0, 0)
  const sent: PhoneNotifyMessage[] = []
  const queue = new PhoneNotifyResearchBatcher({
    send: async (message) => {
      sent.push(message)
    },
    now: () => now
  })
  return {
    queue,
    sent,
    advance: (ms: number) => {
      now += ms
    }
  }
}

describe('research push messages', () => {
  it('say fixed words with the project name, never the record’s own text', () => {
    const message = researchPushMessage([inboxItemPushEntry(item())])
    expect(message?.payload).toEqual({
      v: 1,
      id: expect.stringMatching(/^research:/u),
      title: 'Needs your decision · lora',
      body: 'A Run proposal is waiting for you.',
      target: { kind: 'inbox', worktreeId: WORKTREE, item: item().id }
    })
    expect(JSON.stringify(message)).not.toMatch(/private-run|secret/u)
  })

  it('count a batch by kind, urgent when any entry is', () => {
    const message = researchPushMessage([
      inboxItemPushEntry(item()),
      inboxItemPushEntry(item('proposal', 'main/proposal-2')),
      inboxItemPushEntry(item('graph-node', 'n'))
    ])
    expect(message?.payload).toMatchObject({
      title: 'Needs your decision · lora',
      body: '2 proposals, 1 graph gate.',
      target: { kind: 'inbox', worktreeId: WORKTREE }
    })
    expect(message?.urgency).toBe('high')
  })

  it('keep the Run push for a lone Run end, and fold a watch on the same end into it', () => {
    const runEnd = runEndPushEntry(RUN, 'lora')
    const watch: PhoneNotifyResearchEntry = {
      kind: 'watch',
      worktreeId: WORKTREE,
      projectName: 'lora',
      urgency: 'normal',
      key: 'notice:watch:1'
    }
    expect(researchPushMessage([runEnd, watch])?.payload).toMatchObject({
      title: 'seed 1',
      body: 'Run failed · Main',
      target: { kind: 'run', run: 'seed-1' }
    })
  })
})

describe('the research push batch', () => {
  it('waits out the window for normal news and sends urgent news at once', async () => {
    const { queue, sent, advance } = batcher()
    await queue.enqueue(inboxItemPushEntry(item()))
    advance(30_000)
    await queue.enqueue(inboxItemPushEntry(item('proposal', 'p2')))
    await queue.flush()
    expect(sent).toHaveLength(0)
    advance(PHONE_NOTIFY_RESEARCH_LIMITS.windowMs)
    await queue.flush()
    expect(sent.map((message) => message.payload.body)).toEqual(['2 proposals.'])
    await queue.enqueue(inboxItemPushEntry(item('held-job')))
    expect(sent).toHaveLength(2)
    expect(sent[1]?.urgency).toBe('high')
  })

  it('pushes the same news once, and holds a project over its hourly limit', async () => {
    const { queue, sent, advance } = batcher()
    for (
      let index = 0;
      index < PHONE_NOTIFY_RESEARCH_LIMITS.maxPushesPerProjectPerHour + 1;
      index++
    ) {
      await queue.enqueue(inboxItemPushEntry(item('proposal', `p${index}`)))
      await queue.enqueue(inboxItemPushEntry(item('proposal', `p${index}`)))
      advance(PHONE_NOTIFY_RESEARCH_LIMITS.windowMs)
      await queue.flush()
    }
    expect(sent).toHaveLength(PHONE_NOTIFY_RESEARCH_LIMITS.maxPushesPerProjectPerHour)
    // Already pushed within the day: not again.
    await queue.enqueue(inboxItemPushEntry(item('proposal', 'p0')))
    await queue.enqueue(inboxItemPushEntry(item('proposal', 'late')))
    // Urgent news is not held back by the limit, and brings what waited with it.
    await queue.enqueue(inboxItemPushEntry(item('graph-node', 'gate')))
    expect(sent).toHaveLength(PHONE_NOTIFY_RESEARCH_LIMITS.maxPushesPerProjectPerHour + 1)
    expect(sent.at(-1)?.payload.body).toBe('2 proposals, 1 graph gate.')
    advance(60 * 60_000)
    await queue.flush()
    expect(sent).toHaveLength(PHONE_NOTIFY_RESEARCH_LIMITS.maxPushesPerProjectPerHour + 1)
  })
})

describe('research pushes from the host', () => {
  let userDataPath = ''
  let server: Server
  let origin = ''
  let pushes: Buffer[] = []

  beforeEach(async () => {
    userDataPath = mkdtempSync(join(tmpdir(), 'phone-notify-research-'))
    pushes = []
    server = createServer((request, response) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        pushes.push(Buffer.concat(chunks))
        response.statusCode = 201
        response.end()
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    origin = address && typeof address !== 'string' ? `http://127.0.0.1:${address.port}` : ''
  })

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    rmSync(userDataPath, { recursive: true, force: true })
  })

  function host(paired: Set<string>) {
    const vapid = vapidKeysFromJwk(generateVapidJwk())
    if (!vapid) {
      throw new Error('expected a VAPID key')
    }
    let now = Date.UTC(2026, 11, 15, 2, 0, 0)
    const service = new PhoneNotifyService({
      store: new PhoneNotifySubscriptionStore(userDataPath),
      vapid,
      isPairedDevice: (deviceId) => paired.has(deviceId),
      fetchImpl: (input, init) =>
        globalThis.fetch(
          String(input instanceof Request ? input.url : input).replace(
            'https://web.push.apple.com',
            origin
          ),
          init
        ),
      now: () => now,
      scheduleRetry: (run) => run()
    })
    const receiver = createWebPushReceiver()
    paired.add('phone-a')
    service.subscribe('phone-a', {
      endpoint: 'https://web.push.apple.com/QGuQyavXutnMH8ab',
      keys: receiver.keys,
      applicationServerKey: vapid.publicKey,
      subject: 'https://rkdrn79.github.io/aster-site/app/web-index.html'
    })
    const research = startPhoneNotifyResearch({
      send: (message) => service.notifyMessage(message),
      repos: () => REPOS,
      now: () => now,
      tickMs: 60 * 60_000
    })
    return {
      research,
      receiver,
      advance: (ms: number) => {
        now += ms
      }
    }
  }

  it('turns a Run end into a push to the paired phone, seen either way once', async () => {
    const { research, receiver, advance } = host(new Set())
    research.onRunEnded(RUN)
    // The overview poll and a Run-end event for the same end are one push.
    research.onRunEnded(RUN)
    advance(PHONE_NOTIFY_RESEARCH_LIMITS.windowMs)
    await research.flush()
    expect(pushes).toHaveLength(1)
    expect(JSON.parse(receiver.decrypt(pushes[0] ?? Buffer.alloc(0)))).toMatchObject({
      title: 'seed 1',
      body: 'Run failed · Main',
      target: { kind: 'run', worktreeId: WORKTREE, run: 'seed-1' }
    })
    research.stop()
  })

  it('pushes tagged notices in fixed words, an escalation at once', async () => {
    const { research, receiver } = host(new Set())
    research.onNotification({
      type: 'notification',
      source: 'plugin',
      title: 'Research: w-1 fired',
      body: 'loss < 0.1 at step 900 (/data/private)',
      research: { kind: 'watch', project: '/work/lora/sub', worktreeId: null }
    })
    research.onNotification({
      type: 'notification',
      source: 'plugin',
      title: 'Aster: An agent keeps hitting a blocked step',
      body: 'Rule x refused `rm -rf /data` 3 times.',
      research: { kind: 'escalation', project: null, worktreeId: WORKTREE }
    })
    await expect.poll(() => pushes.length).toBe(1)
    const payload = JSON.parse(receiver.decrypt(pushes[0] ?? Buffer.alloc(0)))
    expect(payload).toMatchObject({
      title: '2 research updates · lora',
      body: '1 watch event, 1 stuck agent.',
      target: { kind: 'inbox', worktreeId: WORKTREE }
    })
    expect(JSON.stringify(payload)).not.toMatch(/private|rm -rf|loss/u)
    research.stop()
  })

  it('pushes nothing once the phone is no longer paired, and never an untagged plugin notice', async () => {
    const paired = new Set<string>()
    const { research } = host(paired)
    research.onNotification({
      type: 'notification',
      source: 'plugin',
      title: 'Some plugin: hello',
      body: 'free text'
    })
    paired.clear()
    research.onNotification({
      type: 'notification',
      source: 'plugin',
      title: 'Aster: stuck',
      body: '',
      research: { kind: 'escalation', project: null, worktreeId: WORKTREE }
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(pushes).toHaveLength(0)
    research.stop()
  })

  it('carries a research tag through the host’s notification stream', async () => {
    const controller = new RuntimeMobileNotificationController()
    const seen: unknown[] = []
    controller.onDispatched((event) => seen.push(event))
    await controller.dispatchPlugin({
      pluginId: 'Research',
      title: 'Research graph',
      body: 'x',
      research: { kind: 'graph', project: '/work/lora', worktreeId: null }
    })
    await expect.poll(() => seen.length).toBe(1)
    expect(seen[0]).toMatchObject({
      source: 'plugin',
      research: { kind: 'graph', project: '/work/lora' }
    })
  })
})
