import { createHash } from 'node:crypto'
import type {
  ResearchInboxItemKind,
  ResearchNoticeKind
} from '../../../shared/research/research-inbox'
import {
  runEndedMessage,
  type PhoneNotifyMessage,
  type PhoneNotifyRunEnd
} from './phone-notify-messages'

// Research pushes to paired phones, in fixed words per kind: never an agent's text, a record's
// title or a path, only the project's name. They are batched the way watch wake-ups are (W):
// what arrives within a short window for one project becomes one push, an hour holds only so
// many per project, and what is urgent goes at once.

export type PhoneNotifyResearchKind = ResearchInboxItemKind | ResearchNoticeKind | 'run-end'

export type PhoneNotifyResearchEntry = {
  kind: PhoneNotifyResearchKind
  worktreeId: string
  projectName: string
  urgency: 'high' | 'normal'
  /** What makes two entries the same news; a key pushed in the last day is not pushed again. */
  key: string
  /** The inbox item, when the entry is one, so a tap can open it. */
  item?: string
  /** A Run's end, pushed as the Run push the phone already opens when it stands alone. */
  run?: PhoneNotifyRunEnd
}

export const PHONE_NOTIFY_RESEARCH_LIMITS = {
  /** Entries for one project within this long of the first become one push. */
  windowMs: 60_000,
  /** At most this many batched pushes per project per hour; urgent ones are not held back. */
  maxPushesPerProjectPerHour: 6,
  /** What is held per project while over the hourly limit; the oldest go first. */
  maxQueuedPerProject: 200,
  /** How long a pushed key is remembered. */
  rememberMs: 24 * 60 * 60_000
} as const

const HOUR_MS = 60 * 60_000
const TITLE_MAX = 80

const DECISION_KINDS: ReadonlySet<PhoneNotifyResearchKind> = new Set<PhoneNotifyResearchKind>([
  'proposal',
  'placement',
  'mirror',
  'plan',
  'memory',
  'graph-node',
  'skeleton',
  'held-job'
])

/** One entry's body, and its noun for a count ("2 proposals"). */
const WORDS: Record<PhoneNotifyResearchKind, { one: string; noun: [string, string] }> = {
  proposal: { one: 'A Run proposal is waiting for you.', noun: ['proposal', 'proposals'] },
  placement: {
    one: 'A Run wants to go to another server.',
    noun: ['placement', 'placements']
  },
  mirror: { one: 'A server mirror is waiting to be registered.', noun: ['mirror', 'mirrors'] },
  plan: { one: 'An experiment plan is waiting for you.', noun: ['plan', 'plans'] },
  memory: { one: 'A memory note is waiting for review.', noun: ['memory note', 'memory notes'] },
  'graph-node': { one: 'A research graph is waiting on you.', noun: ['graph gate', 'graph gates'] },
  'graph-stuck': {
    one: 'A graph step has made no progress for an hour.',
    noun: ['stuck step', 'stuck steps']
  },
  'claim-mismatch': {
    one: 'A number in the paper no longer matches its Run.',
    noun: ['paper number', 'paper numbers']
  },
  'claim-unbacked': {
    one: 'Numbers in the paper have no record.',
    noun: ['unbacked number', 'unbacked numbers']
  },
  skeleton: { one: 'A writing outline is waiting to be confirmed.', noun: ['outline', 'outlines'] },
  'watch-failure': {
    one: 'A watch could not wake its agent.',
    noun: ['undelivered watch', 'undelivered watches']
  },
  'watch-parked': {
    one: 'Job results are waiting for a chat you closed.',
    noun: ['closed chat waiting', 'closed chats waiting']
  },
  escalation: {
    one: 'An agent stopped and is asking how to go on.',
    noun: ['stuck agent', 'stuck agents']
  },
  'held-job': { one: 'A GPU job is held by the budget.', noun: ['held job', 'held jobs'] },
  'remote-run-paused': {
    one: 'A Run’s results wait until your desktop reconnects.',
    noun: ['paused Run', 'paused Runs']
  },
  watch: { one: 'A watched Run reached its condition.', noun: ['watch event', 'watch events'] },
  graph: { one: 'A research graph has news for you.', noun: ['graph update', 'graph updates'] },
  'run-end': { one: 'A Run ended.', noun: ['Run ended', 'Runs ended'] }
}

/** A lone entry's title, before the project name; a decision always reads the same. */
const NOTICE_HEADLINES: Partial<Record<PhoneNotifyResearchKind, string>> = {
  escalation: 'An agent needs you',
  'watch-failure': 'A watch needs you',
  'watch-parked': 'A watch needs you',
  graph: 'Research graph',
  'graph-stuck': 'Research graph'
}

function headline(kind: PhoneNotifyResearchKind): string {
  return DECISION_KINDS.has(kind) ? 'Needs your decision' : (NOTICE_HEADLINES[kind] ?? 'Research')
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`
}

function countsText(entries: readonly PhoneNotifyResearchEntry[]): string {
  const counts = new Map<PhoneNotifyResearchKind, number>()
  for (const entry of entries) {
    counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1)
  }
  const parts = [...counts].map(
    ([kind, count]) => `${count} ${WORDS[kind].noun[count === 1 ? 0 : 1]}`
  )
  return parts.length > 3 ? `${parts.slice(0, 3).join(', ')}, and more` : parts.join(', ')
}

/** One project's batch as one push. A lone Run end keeps the Run push the phone already opens. */
export function researchPushMessage(
  entries: readonly PhoneNotifyResearchEntry[]
): PhoneNotifyMessage | null {
  const first = entries[0]
  if (!first) {
    return null
  }
  // Why fold watch events into Run ends: a watch on `--on exit` fires for the same end.
  const shown = entries.some((entry) => entry.kind === 'run-end')
    ? entries.filter((entry) => entry.kind !== 'watch')
    : entries
  const lone = shown.length === 1 ? shown[0] : undefined
  if (lone?.run) {
    return runEndedMessage(lone.run)
  }
  const digest = createHash('sha256')
    .update(shown.map((entry) => entry.key).join('\n'))
    .digest('hex')
    .slice(0, 16)
  const decisions = shown.every((entry) => DECISION_KINDS.has(entry.kind))
  const title = lone
    ? headline(lone.kind)
    : decisions
      ? 'Needs your decision'
      : `${shown.length} research updates`
  const id = `research:${first.worktreeId}:${digest}`
  return {
    payload: {
      v: 1,
      id,
      title: clip(`${title} · ${first.projectName}`, TITLE_MAX),
      body: lone ? WORDS[lone.kind].one : `${countsText(shown)}.`,
      target: {
        kind: 'inbox',
        worktreeId: first.worktreeId,
        ...(lone?.item ? { item: lone.item } : {})
      }
    },
    urgency: shown.some((entry) => entry.urgency === 'high') ? 'high' : 'normal',
    // Why the push's own id: the batch already spaces pushes, so a burst cooldown would only drop one.
    cooldownKey: id
  }
}

type BatcherOptions = {
  send: (message: PhoneNotifyMessage) => Promise<void>
  now?: () => number
}

/** Holds research entries per project and sends each project's batch when it is due. */
export class PhoneNotifyResearchBatcher {
  private readonly queues = new Map<string, PhoneNotifyResearchEntry[]>()
  private readonly firstAt = new Map<string, number>()
  private readonly sentAt = new Map<string, number[]>()
  private readonly remembered = new Map<string, number>()
  private readonly now: () => number
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(private readonly options: BatcherOptions) {
    this.now = options.now ?? Date.now
  }

  start(tickMs = 15_000): void {
    this.timer ??= setInterval(() => void this.flush(), tickMs)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  /** Queues an entry not pushed in the last day; an urgent one is flushed at once. */
  enqueue(entry: PhoneNotifyResearchEntry): Promise<void> {
    const now = this.now()
    for (const [key, at] of this.remembered) {
      if (now - at >= PHONE_NOTIFY_RESEARCH_LIMITS.rememberMs) {
        this.remembered.delete(key)
      }
    }
    const queue = this.queues.get(entry.worktreeId) ?? []
    if (this.remembered.has(entry.key) || queue.some((queued) => queued.key === entry.key)) {
      return Promise.resolve()
    }
    queue.push(entry)
    this.queues.set(
      entry.worktreeId,
      queue.slice(-PHONE_NOTIFY_RESEARCH_LIMITS.maxQueuedPerProject)
    )
    if (!this.firstAt.has(entry.worktreeId)) {
      this.firstAt.set(entry.worktreeId, now)
    }
    return entry.urgency === 'high' ? this.flush() : Promise.resolve()
  }

  /** Sends every project whose batch is due: urgent, or past the window and under the hourly cap. */
  async flush(): Promise<void> {
    const now = this.now()
    const sends: Promise<void>[] = []
    for (const [project, queue] of this.queues) {
      const recent = (this.sentAt.get(project) ?? []).filter((at) => now - at < HOUR_MS)
      const urgent = queue.some((entry) => entry.urgency === 'high')
      const ripe = now - (this.firstAt.get(project) ?? now) >= PHONE_NOTIFY_RESEARCH_LIMITS.windowMs
      const room = recent.length < PHONE_NOTIFY_RESEARCH_LIMITS.maxPushesPerProjectPerHour
      if (!queue.length || !(urgent || (ripe && room))) {
        this.sentAt.set(project, recent)
        continue
      }
      const message = researchPushMessage(queue)
      this.queues.delete(project)
      this.firstAt.delete(project)
      this.sentAt.set(project, [...recent, now])
      for (const entry of queue) {
        this.remembered.set(entry.key, now)
      }
      if (message) {
        sends.push(
          this.options
            .send(message)
            .catch((error: unknown) => console.warn('[phone-notify] research push failed', error))
        )
      }
    }
    await Promise.all(sends)
  }
}
