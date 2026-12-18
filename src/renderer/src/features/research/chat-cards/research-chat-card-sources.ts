import type { ExperimentRecord } from '../../../../../shared/research/research-records'
import type { ResearchProposal } from '../../../../../shared/research/research-proposals'
import type {
  ResearchClaimsAuditResult,
  ResearchUnbackedNumbers
} from '../../../../../shared/research/research-harness-results'
import {
  skeletonAwaitsPerson,
  type WritingSkeleton
} from '../../../../../shared/research/research-writing-results'
import type { ResearchRunWatchSummary } from '../../../../../shared/research/research-run-agent-status'
import type { ResearchMemoryList } from '../../../../../shared/research/research-memory'
import { groupResearchParkedWatches } from '../../../../../shared/research/research-watch-parked'
import { slotText } from '../../../../../research-harness/research-rebuttal-records.mjs'
import type { ResearchConversationHome } from '../research-conversation-home'
import { figureDiffCount } from '../research-figure-diff'
import type { FigureTurnEntry } from '../research-figure-turn'
import type { RebuttalSnapshot } from '../research-rebuttal-snapshot'
import type { ResearchChatCardKind, ResearchChatCardOf } from './research-chat-card-types'

// What waits on the person, read from the harness's records, as cards. Each reader keeps only what
// needs a decision and leaves the rest to the page that shows the whole record.

/** Epoch ms of an ISO time, or `fallback` when the record's time cannot be read. */
function timeOf(iso: string | null | undefined, fallback: number): number {
  const time = iso ? Date.parse(iso) : Number.NaN
  return Number.isNaN(time) ? fallback : time
}

/** An approved Run that needs a code change and has not been handed to a coding chat yet. */
export function proposalAwaitsImplementation(proposal: ResearchProposal): boolean {
  return proposal.state === 'approved' && proposal.needsCode && proposal.handoff === null
}

/**
 * A pending proposal is a Run waiting for approval; one decided stays out, except one approved
 * that still waits for "Implement", so the person implements it where they approved it. One that
 * carries a mirror request asks the person to register the server once, so it is a mirror card;
 * one that carries a placement (a Run to go to another server) asks where, so it is a placement
 * card.
 */
export function proposalCards(
  lists: readonly { experiment: ExperimentRecord; proposals: readonly ResearchProposal[] }[],
  now = Date.now()
): (
  | ResearchChatCardOf<'proposal'>
  | ResearchChatCardOf<'placement'>
  | ResearchChatCardOf<'mirror'>
)[] {
  return lists.flatMap(({ experiment, proposals }) =>
    proposals
      .filter((proposal) => proposal.state === 'pending' || proposalAwaitsImplementation(proposal))
      .map((proposal) => {
        const at = timeOf(proposal.at, now)
        const { placement, mirror } = proposal
        if (mirror) {
          return {
            id: `mirror:${experiment.id}:${proposal.id}`,
            kind: 'mirror' as const,
            at,
            data: { proposal, experiment, request: mirror }
          }
        }
        return placement
          ? {
              id: `placement:${experiment.id}:${proposal.id}`,
              kind: 'placement' as const,
              at,
              data: { proposal, experiment, placement }
            }
          : {
              id: `proposal:${experiment.id}:${proposal.id}`,
              kind: 'proposal' as const,
              at,
              data: { proposal, experiment }
            }
      })
  )
}

/** The mismatch's numbers, so the same claim asks again when its Run moves again. */
function claimSignature(claim: ResearchClaimsAuditResult['claims'][number]): string {
  return claim.evidence.map((item) => `${item.currentValue}/${item.recordedValue}`).join(',')
}

/** Claims whose number the paper no longer agrees with its Run on. */
export function claimCards(
  audit: ResearchClaimsAuditResult | null,
  firstSeen: (id: string) => number
): ResearchChatCardOf<'claim'>[] {
  return (audit?.claims ?? [])
    .filter((claim) => claim.status === 'mismatch')
    .map((claim) => {
      const id = `claim:${claim.id}:${claimSignature(claim)}`
      return { id, kind: 'claim' as const, at: firstSeen(id), data: { claim } }
    })
}

function unbackedSignature(numbers: ResearchUnbackedNumbers['unbacked']): string {
  return numbers.map((item) => `${item.file}:${item.line}:${item.text}`).join('|')
}

/** The paper's result numbers no claim backs, as one card: they are one question, not many. */
export function unbackedCards(
  scan: ResearchUnbackedNumbers | null,
  firstSeen: (id: string) => number
): ResearchChatCardOf<'unbacked'>[] {
  if (!scan || scan.unbacked.length === 0) {
    return []
  }
  const id = `unbacked:${unbackedSignature(scan.unbacked)}`
  return [{ id, kind: 'unbacked', at: firstSeen(id), data: { numbers: scan.unbacked } }]
}

/** What the Figure agent's finished turn in this chat changed, until the person keeps or undoes it. */
export function figureCards(
  figures: Readonly<Record<string, FigureTurnEntry>>,
  sessionId: string
): ResearchChatCardOf<'figure'>[] {
  return Object.values(figures).flatMap(({ turn, barDismissed }) => {
    const changes = turn.diff ? figureDiffCount(turn.diff) : 0
    if (
      turn.sessionId !== sessionId ||
      turn.phase !== 'done' ||
      barDismissed ||
      changes === 0 ||
      turn.beforeText === null
    ) {
      return []
    }
    return [
      {
        id: `figure:${turn.id}`,
        kind: 'figure' as const,
        at: turn.startedAt,
        data: { target: turn.target, request: turn.request, changes }
      }
    ]
  })
}

/** Agent text waiting to be taken into a reply, and manuscript edits waiting for approval. */
export function rebuttalCards(
  snapshot: Pick<RebuttalSnapshot, 'issues' | 'bundle' | 'proposals' | 'paperChanges'> | null,
  now = Date.now()
): (ResearchChatCardOf<'rebuttal-reply'> | ResearchChatCardOf<'rebuttal-change'>)[] {
  if (!snapshot || snapshot.issues.length > 0) {
    return []
  }
  const slug = snapshot.bundle.meta.slug
  const replies = snapshot.proposals
    .filter((proposal) => !proposal.applied)
    .map((proposal) => ({
      id: `rebuttal-reply:${slug}:${proposal.id}`,
      kind: 'rebuttal-reply' as const,
      at: timeOf(proposal.at, now),
      data: { proposal, current: slotText(snapshot.bundle, proposal.slot) ?? '', slug }
    }))
  const changes = snapshot.paperChanges
    .filter((change) => change.status === 'pending')
    .map((change) => ({
      id: `rebuttal-change:${slug}:${change.id}`,
      kind: 'rebuttal-change' as const,
      at: timeOf(change.at, now),
      data: { change, slug }
    }))
  return [...replies, ...changes]
}

/** A skeleton the person asked to check first and has not confirmed; the agent's own plans stay out. */
export function skeletonCards(
  skeletons: readonly WritingSkeleton[],
  now = Date.now()
): ResearchChatCardOf<'skeleton'>[] {
  return skeletons.filter(skeletonAwaitsPerson).map((skeleton) => ({
    // The time in the id: a newer draft after a decision asks again.
    id: `skeleton:${skeleton.path}@${skeleton.updatedAt ?? ''}`,
    kind: 'skeleton' as const,
    at: timeOf(skeleton.updatedAt, now),
    data: { skeleton }
  }))
}

/** Claims and decisions an agent proposed for the project's memory that wait for the person. */
export function memoryCards(
  list: ResearchMemoryList | null,
  now = Date.now()
): ResearchChatCardOf<'memory'>[] {
  const records = list?.records ?? []
  return records
    .filter((record) => record.state === 'pending')
    .map((record) => ({
      // The revision in the id: an edited candidate asks again.
      id: `memory:${record.id}:${record.revision}`,
      kind: 'memory' as const,
      at: timeOf(record.createdAt, now),
      data: {
        record,
        replaced: (record.replaces && records.find((other) => other.id === record.replaces)) || null
      }
    }))
}

/** Delivery states after which no retry will change anything. */
const GAVE_UP = new Set(['failed', 'expired'])

function watchBelongsHere(
  watch: ResearchRunWatchSummary,
  sessionId: string,
  openSessionIds: ReadonlySet<string>,
  adoptsOrphans: boolean
): boolean {
  const owner = /^chat (.+)$/.exec(watch.owner ?? '')?.[1]
  if (!owner) {
    return false
  }
  // The chat that was to be woken shows it; one whose chat is gone shows in a general chat.
  return owner === sessionId || (adoptsOrphans && !openSessionIds.has(owner))
}

/** Wake-ups of this chat's watches that Aster gave up delivering. */
export function watchCards(
  watches: readonly ResearchRunWatchSummary[],
  input: { sessionId: string; openSessionIds: ReadonlySet<string>; adoptsOrphans: boolean },
  now = Date.now()
): ResearchChatCardOf<'watch'>[] {
  return watches.flatMap((watch) => {
    if (!watchBelongsHere(watch, input.sessionId, input.openSessionIds, input.adoptsOrphans)) {
      return []
    }
    return (
      watch.fired
        // A result kept for a closed chat that then expired was already its own card.
        .filter((event) => GAVE_UP.has(event.delivery.state) && !event.delivery.parked)
        .map((event) => ({
          id: `watch:${watch.id}:${event.firedAt}`,
          kind: 'watch' as const,
          at: timeOf(event.firedAt, now),
          data: {
            watch,
            firedAt: event.firedAt,
            condition: event.condition,
            reason: event.delivery.detail
          }
        }))
    )
  })
}

/** The closed chat a summary's `chat <id>` owner names. */
function chatOwnerOf(watch: ResearchRunWatchSummary): string | null {
  return /^chat (.+)$/.exec(watch.owner ?? '')?.[1] ?? null
}

/**
 * Results kept for chats whose tab was closed: one card per closed chat, however many jobs, Runs
 * and sweeps it waited on. The id changes when more results join, so a dismissed card asks again.
 */
export function watchParkedCards(
  watches: readonly ResearchRunWatchSummary[],
  input: { sessionId: string; openSessionIds: ReadonlySet<string>; adoptsOrphans: boolean },
  now = Date.now()
): ResearchChatCardOf<'watch-parked'>[] {
  const here = watches.filter((watch) =>
    watchBelongsHere(watch, input.sessionId, input.openSessionIds, input.adoptsOrphans)
  )
  const groups = groupResearchParkedWatches(
    here.map((watch) => ({
      id: watch.id,
      kind: watch.kind,
      target: `${watch.targetId ?? ''}:${watch.projectPath}:${watch.run}`,
      ownerSessionId: chatOwnerOf(watch),
      sweepId: watch.sweep?.id ?? null,
      fired: watch.fired
    }))
  )
  return groups.map((group) => ({
    id: `watch-parked:${group.owner}:${group.events.length}:${group.at}`,
    kind: 'watch-parked' as const,
    at: timeOf(group.at, now),
    data: {
      owner: group.owner,
      ownerName:
        here.find((watch) => chatOwnerOf(watch) === group.owner && watch.ownerName)?.ownerName ??
        null,
      jobs: group.jobs,
      runs: group.runs
    }
  }))
}

/** What a chat is asked about: which kinds of card, and the one Experiment a proposal may be of. */
export type ResearchChatCardScope = {
  kinds: ReadonlySet<ResearchChatCardKind>
  /** Proposals of this Experiment only; null for all of the project's. */
  experimentId: string | null
  /** Takes the failed wake-ups of chats that are gone, which no other chat would show. */
  adoptsOrphanWatches: boolean
}

const EVERY_KIND: readonly ResearchChatCardKind[] = [
  'proposal',
  'placement',
  'mirror',
  'claim',
  'unbacked',
  'figure',
  'rebuttal-reply',
  'rebuttal-change',
  'skeleton',
  'memory',
  'watch',
  'watch-parked',
  'graph',
  'graph-node'
]

/**
 * Which cards a chat shows, by the page it belongs to. A chat of no page (the project's own chat)
 * shows them all; a page's chat shows what that page decides, so the Figure agent's chat is not
 * asked about claims. A failed wake-up belongs to the chat that was to be woken, whatever its page.
 */
export function researchChatCardScopeForHome(
  home: ResearchConversationHome
): ResearchChatCardScope {
  // A graph, like a watch, belongs to the chat that set it up, whatever its page.
  const only = (...kinds: ResearchChatCardKind[]): ReadonlySet<ResearchChatCardKind> =>
    new Set([...kinds, 'watch', 'watch-parked', 'graph', 'graph-node'])
  switch (home.kind) {
    case 'experiment':
      return {
        kinds: only('proposal', 'placement', 'mirror', 'memory'),
        experimentId: home.experimentId,
        adoptsOrphanWatches: false
      }
    case 'writing':
      return {
        kinds: only('claim', 'unbacked', 'skeleton'),
        experimentId: null,
        adoptsOrphanWatches: false
      }
    case 'figures':
      return { kinds: only('figure'), experimentId: null, adoptsOrphanWatches: false }
    case 'rebuttal':
      return {
        kinds: only('rebuttal-reply', 'rebuttal-change'),
        experimentId: null,
        adoptsOrphanWatches: false
      }
    case 'library':
      return { kinds: only(), experimentId: null, adoptsOrphanWatches: false }
    case 'workbench':
      return { kinds: new Set(EVERY_KIND), experimentId: null, adoptsOrphanWatches: true }
  }
}
