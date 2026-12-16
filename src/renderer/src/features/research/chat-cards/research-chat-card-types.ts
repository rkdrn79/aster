import type { ExperimentRecord } from '../../../../../shared/research/research-records'
import type { ResearchProposal } from '../../../../../shared/research/research-proposals'
import type { ResearchPlacement } from '../../../../../shared/research/research-remote-run'
import type { ResearchMirrorRequest } from '../../../../../shared/research/research-mirror'
import type {
  ResearchClaimAudit,
  ResearchUnbackedNumbers
} from '../../../../../shared/research/research-harness-results'
import type { WritingSkeleton } from '../../../../../shared/research/research-writing-results'
import type { ResearchRunWatchSummary } from '../../../../../shared/research/research-run-agent-status'
import type {
  RebuttalPaperChange,
  RebuttalReplyProposal
} from '../../../../../research-harness/research-rebuttal-records.mjs'
import type { ResearchMemoryRecord } from '../../../../../shared/research/research-memory'
import type { FigureTarget } from '../research-figures-export'
import type {
  GraphNodeView,
  GraphView
} from '../../../../../research-harness/research-graph-state.mjs'

/** The chat a card sits in and the project it belongs to. */
export type ResearchChatCardChat = {
  sessionId: string
  hostId: string
  workspaceId: string
  workspacePath: string
}

/** What each kind of card carries. A host record that needs the person becomes one of these. */
export type ResearchChatCardData = {
  proposal: { proposal: ResearchProposal; experiment: ExperimentRecord }
  /** A proposal to run on another server, which waits for the person's decision on where. */
  placement: {
    proposal: ResearchProposal
    experiment: ExperimentRecord
    placement: ResearchPlacement
  }
  /** A proposal whose server needs a registered mirror, so its Runs go with this computer off. */
  mirror: {
    proposal: ResearchProposal
    experiment: ExperimentRecord
    request: ResearchMirrorRequest
  }
  claim: { claim: ResearchClaimAudit }
  unbacked: { numbers: ResearchUnbackedNumbers['unbacked'] }
  figure: { target: FigureTarget; request: string; changes: number }
  'rebuttal-reply': { proposal: RebuttalReplyProposal; current: string; slug: string }
  'rebuttal-change': { change: RebuttalPaperChange; slug: string }
  skeleton: { skeleton: WritingSkeleton }
  /** A claim or decision an agent proposed for the project's memory, and the record it corrects. */
  memory: { record: ResearchMemoryRecord; replaced: ResearchMemoryRecord | null }
  watch: {
    watch: ResearchRunWatchSummary
    firedAt: string
    /** The condition that fired, as `research watch --on` wrote it. */
    condition: string
    reason: string | null
  }
  /** Results kept for a chat whose tab was closed: one card per closed chat. */
  'watch-parked': {
    /** The closed chat's session id. */
    owner: string
    /** Its name as its host recorded it; null while unnamed or from an older host. */
    ownerName: string | null
    jobs: number
    runs: number
  }
  /** A research graph this chat defined: where it stands, while it runs and once it ends. */
  graph: { graph: GraphView }
  /** A human node of a graph, waiting on the person's Approve or Decline. */
  'graph-node': { graph: { id: string; name: string }; node: GraphNodeView; next: string[] }
}

export type ResearchChatCardKind = keyof ResearchChatCardData

export const RESEARCH_CHAT_CARD_KINDS = [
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
] as const satisfies readonly ResearchChatCardKind[]

/** One decision that waits on the person. */
export type ResearchChatCardOf<K extends ResearchChatCardKind> = {
  /** Stable while the same thing waits, so a decision is remembered against it. */
  id: string
  kind: K
  /** Epoch ms the card is anchored at: when the record appeared, not when it was drawn. */
  at: number
  data: ResearchChatCardData[K]
}

export type ResearchChatCard = {
  [K in ResearchChatCardKind]: ResearchChatCardOf<K>
}[ResearchChatCardKind]

export type ResearchChatCardProps<K extends ResearchChatCardKind> = {
  card: ResearchChatCardOf<K>
  chat: ResearchChatCardChat
  /** Collapses the card to a one-line receipt saying what was decided. */
  decided: (receipt: string) => void
}

/** What a decided card leaves behind. It is all a receipt row needs, so it outlives its record. */
export type ResearchChatCardReceipt = {
  id: string
  kind: ResearchChatCardKind
  /** Where the card stood, so the receipt takes its place. */
  at: number
  decidedAt: number
  text: string
}

/** A row of the chat's card layer: a card waiting, or the receipt of one decided. */
export type ResearchChatCardRowItem =
  | { id: string; at: number; kind: 'card'; card: ResearchChatCard }
  | { id: string; at: number; kind: 'receipt'; receipt: ResearchChatCardReceipt }
