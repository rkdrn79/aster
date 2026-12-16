import { translate } from '@/i18n/i18n'
import type {
  ResearchInboxItem,
  ResearchInboxItemKind
} from '../../../../shared/research/research-inbox'

/** One thing waiting on the person, with the server it waits on. */
export type PhoneInboxEntry = {
  hostId: string
  hostName: string
  item: ResearchInboxItem
}

/** Stable across refreshes while the record waits; a rewritten record keeps its key, not its hash. */
export function phoneInboxEntryKey(
  entry: Pick<PhoneInboxEntry, 'hostId'> & {
    item: Pick<ResearchInboxItem, 'id'>
  }
): string {
  return `${entry.hostId}\0${entry.item.id}`
}

export type PhoneInboxGroupKey = 'now' | 'waiting'

export type PhoneInboxGroup = { key: PhoneInboxGroupKey; entries: PhoneInboxEntry[] }

function waitingSince(entry: PhoneInboxEntry): number {
  const at = Date.parse(entry.item.at)
  return Number.isNaN(at) ? Number.MAX_SAFE_INTEGER : at
}

/**
 * Urgent items first (graph gates, placements, held jobs), then the rest; within each, the one
 * that has waited longest on top. Empty groups are left out.
 */
export function groupPhoneInbox(entries: readonly PhoneInboxEntry[]): PhoneInboxGroup[] {
  const sorted = [...entries].sort(
    (a, b) =>
      waitingSince(a) - waitingSince(b) ||
      a.hostName.localeCompare(b.hostName) ||
      a.item.id.localeCompare(b.item.id)
  )
  const now = sorted.filter((entry) => entry.item.urgency === 'high')
  const waiting = sorted.filter((entry) => entry.item.urgency !== 'high')
  return [
    ...(now.length > 0 ? [{ key: 'now' as const, entries: now }] : []),
    ...(waiting.length > 0 ? [{ key: 'waiting' as const, entries: waiting }] : [])
  ]
}

/** How many entries need a decision, for the tab badge: every kind counts, the person decides all. */
export function phoneInboxCount(entries: readonly PhoneInboxEntry[]): number {
  return entries.length
}

/** Whether the list mixes servers or projects, so each row names where it belongs. */
export function phoneInboxContext(entries: readonly PhoneInboxEntry[]): {
  showHost: boolean
  showProject: boolean
} {
  return {
    showHost: new Set(entries.map((entry) => entry.hostId)).size > 1,
    showProject:
      new Set(entries.map((entry) => `${entry.hostId}\0${entry.item.worktreeId}`)).size > 1
  }
}

/** The place line of a row: `server · project`, only the parts that tell rows apart. */
export function phoneInboxPlace(
  entry: PhoneInboxEntry,
  context: { showHost: boolean; showProject: boolean }
): string | null {
  const parts = [
    context.showHost ? entry.hostName : null,
    context.showProject ? entry.item.projectName : null
  ].filter((part): part is string => Boolean(part))
  return parts.length > 0 ? parts.join(' · ') : null
}

/** The kind's name in the UI language; research nouns (Run, Claim, Watch) stay English in Korean. */
export function phoneInboxKindLabel(kind: ResearchInboxItemKind): string {
  switch (kind) {
    case 'proposal':
      return translate('research.chatCards.proposal.label', 'Run proposal')
    case 'placement':
      return translate('research.chatCards.placement.label', 'Run placement')
    case 'mirror':
      return translate('research.chatCards.mirror.label', 'Mirror registration')
    case 'plan':
      return translate('web.phoneInbox.kind.plan', 'Plan to approve')
    case 'memory':
      return translate('research.chatCards.memory.label', 'Remember this?')
    case 'graph-node':
      return translate('research.chatCards.graphNode.label', 'Graph decision')
    case 'graph-stuck':
      return translate('web.phoneInbox.kind.graphStuck', 'Graph step stuck')
    case 'claim-mismatch':
      return translate('research.chatCards.claim.label', 'Claim mismatch')
    case 'claim-unbacked':
      return translate('research.chatCards.unbacked.label', 'Numbers without a claim')
    case 'skeleton':
      return translate('research.chatCards.skeleton.label', 'Writing skeleton')
    case 'watch-failure':
      return translate('research.chatCards.watch.label', 'Watch could not wake the agent')
    case 'watch-parked':
      return translate('research.chatCards.watchParked.label', 'Results for a closed chat')
    case 'escalation':
      return translate('web.phoneInbox.kind.escalation', 'Agent needs help')
    case 'held-job':
      return translate('web.phoneInbox.kind.heldJob', 'Held job')
    case 'remote-run-paused':
      return translate('web.phoneInbox.kind.remoteRunPaused', 'Run waiting for your Mac')
  }
}

type TitleParams = NonNullable<ResearchInboxItem['titleParams']>

/** A name the title phrase needs, as text; null when the host did not send it. */
function titleText(params: TitleParams, name: string): string | null {
  const value = params[name]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

/**
 * The item's title in the UI language. A title the host built from a phrase (`titleKey`) is said
 * here, so a Korean phone reads Korean; any other title is the record's own text, and one from an
 * older host, or one whose values did not arrive, keeps the host's English words.
 */
export function phoneInboxItemTitle(
  item: Pick<ResearchInboxItem, 'title' | 'titleKey' | 'titleParams'>
): string {
  const params = item.titleParams ?? {}
  const run = titleText(params, 'run')
  const server = titleText(params, 'server')
  const file = titleText(params, 'file')
  const section = titleText(params, 'section')
  const jobId = titleText(params, 'jobId')
  const count = typeof params.count === 'number' ? params.count : null
  switch (item.titleKey) {
    case 'watch-failure.run':
      return run === null
        ? item.title
        : translate(
            'web.phoneInbox.title.watchRun',
            'A watch on {{run}} could not wake its agent',
            {
              run
            }
          )
    case 'watch-failure.job':
      return translate('web.phoneInbox.title.watchJob', 'A job watch could not wake its agent')
    case 'watch-parked':
      return translate('web.phoneInbox.title.watchParked', 'Results waiting for a closed chat')
    case 'remote-run-paused':
      return run === null || server === null
        ? item.title
        : translate(
            'web.phoneInbox.title.remoteRunPaused',
            '{{run}} on {{server}}: results return when your desktop reconnects',
            { run, server }
          )
    case 'claim-unbacked':
      return count === null || file === null
        ? item.title
        : translate(
            'web.phoneInbox.title.unbacked',
            '{{count}} numbers with no record in {{file}}',
            {
              count,
              file,
              defaultValue_one: '{{count}} number with no record in {{file}}'
            }
          )
    case 'skeleton':
      return section === null
        ? item.title
        : translate('web.phoneInbox.title.skeleton', 'Confirm the {{section}} outline', { section })
    case 'held-job':
      return jobId === null
        ? item.title
        : translate(
            'web.phoneInbox.title.heldJob',
            'Job {{jobId}} is held behind your GPU limits',
            { jobId }
          )
    case 'escalation.loop-guard':
      return translate('web.phoneInbox.title.loopGuard', 'An agent keeps repeating a failing step')
    case 'escalation.loop-repeat':
      return translate('web.phoneInbox.title.loopRepeat', 'An agent keeps repeating the same step')
    case 'escalation.rule-escalation':
      return translate(
        'web.phoneInbox.title.ruleEscalation',
        'An agent keeps hitting a blocked step'
      )
    case undefined:
      return item.title
  }
}

/** The kinds whose decision is a call on the server; the rest open the chat or only inform. */
export function phoneInboxDecidesOnServer(item: Pick<ResearchInboxItem, 'decideMethod'>): boolean {
  return item.decideMethod !== null
}

/** A deep link target: which server and item a tapped push or a Home row names. */
export type PhoneInboxOpenTarget = {
  /** The paired server; null when only the item is known (a push carries no server id). */
  hostId: string | null
  /** `ResearchInboxItem.id`; null opens the list. */
  itemId: string | null
  worktreeId: string | null
  kind: ResearchInboxItemKind | null
}

/** Which entry a target names: by id and server, else by id alone, else the project's newest. */
export function resolvePhoneInboxTarget(
  entries: readonly PhoneInboxEntry[],
  target: PhoneInboxOpenTarget
): PhoneInboxEntry | null {
  const scoped = target.hostId ? entries.filter((entry) => entry.hostId === target.hostId) : entries
  if (target.itemId) {
    return scoped.find((entry) => entry.item.id === target.itemId) ?? null
  }
  const inProject = target.worktreeId
    ? scoped.filter((entry) => entry.item.worktreeId === target.worktreeId)
    : []
  const matching = target.kind
    ? inProject.filter((entry) => entry.item.kind === target.kind)
    : inProject
  const pool = matching.length > 0 ? matching : inProject
  return [...pool].sort((a, b) => waitingSince(b) - waitingSince(a))[0] ?? null
}
