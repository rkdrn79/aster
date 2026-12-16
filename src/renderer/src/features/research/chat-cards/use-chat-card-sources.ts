import { useCallback, useEffect, useMemo } from 'react'
import { useAppStore } from '@/store'
import { useResearchRecords } from '../research-records-store'
import { useResearchWritingSkeletons } from '../use-research-writing-skeletons'
import { useFigureTurn } from '../research-figure-turn'
import {
  openRebuttalProject,
  useRebuttalAutoRefresh,
  useResearchRebuttal
} from '../research-rebuttal-store'
import { rebuttalOwnerKey } from '../research-rebuttal-files'
import type { ExperimentRecord } from '../../../../../shared/research/research-records'
import type { ResearchProposal } from '../../../../../shared/research/research-proposals'
import type {
  ResearchClaimsAuditResult,
  ResearchUnbackedNumbers
} from '../../../../../shared/research/research-harness-results'
import type { ResearchRunWatchSummary } from '../../../../../shared/research/research-run-agent-status'
import { listResearchMemory } from '../research-memory-actions'
import { listResearchWorkspaceWatches, researchRecords } from '../research-host-record-routes'
import {
  researchRecordsPollMs,
  researchRecordsReachable,
  researchRecordsSlug
} from '../research-host-records'
import { useChatCardPoll } from './use-chat-card-poll'
import { useGraphCards } from './research-chat-card-graph-sources'
import {
  claimCards,
  figureCards,
  memoryCards,
  proposalCards,
  rebuttalCards,
  skeletonCards,
  unbackedCards,
  watchCards,
  watchParkedCards,
  type ResearchChatCardScope
} from './research-chat-card-sources'
import { useResearchChatCardStore, researchChatFirstSeen } from './research-chat-card-store'
import type { ResearchChatCard, ResearchChatCardChat } from './research-chat-card-types'

const PROPOSALS_MS = 10_000
const CLAIMS_MS = 45_000
const WATCHES_MS = 30_000
const MEMORY_MS = 10_000
const EMPTY_EXPERIMENTS: ExperimentRecord[] = []
const NO_SESSIONS: ReadonlySet<string> = new Set()

type ProposalList = { experiment: ExperimentRecord; proposals: ResearchProposal[] }

/** Proposals of the project's Experiments, here or on its server, so a pending one is asked about in the chat. */
function useProposalCards(
  chat: ResearchChatCardChat,
  scope: ResearchChatCardScope,
  enabled: boolean,
  refreshKey: number
): ResearchChatCard[] {
  const records = useResearchRecords((state) => state.document)
  const experiments = useMemo(
    () =>
      (records?.experiments ?? EMPTY_EXPERIMENTS).filter(
        (experiment) =>
          experiment.workspaceId === chat.workspaceId &&
          experiment.hostId === chat.hostId &&
          !experiment.archived &&
          (scope.experimentId === null || experiment.id === scope.experimentId) &&
          researchRecordsSlug(experiment) !== null
      ),
    [records, chat.workspaceId, chat.hostId, scope.experimentId]
  )
  const read = useCallback(
    async (): Promise<ProposalList[]> =>
      Promise.all(
        experiments.map(async (experiment) => ({
          experiment,
          proposals: (
            await researchRecords.proposals.list(experiment, {
              workspacePath: experiment.workspacePath,
              experiment: researchRecordsSlug(experiment) ?? '',
              // Why all: an approved code change keeps its card until someone implements it.
              state: 'all'
            })
          ).proposals
        }))
      ),
    [experiments]
  )
  const wanted =
    scope.kinds.has('proposal') || scope.kinds.has('placement') || scope.kinds.has('mirror')
  const lists = useChatCardPoll(
    enabled && wanted && experiments.length > 0 ? read : null,
    researchRecordsPollMs(chat.hostId, PROPOSALS_MS),
    refreshKey
  )
  const kinds = scope.kinds
  // Why: a pending proposal is one kind of the three; a chat that shows only some skips the rest.
  return useMemo(
    () => proposalCards(lists ?? []).filter((card) => kinds.has(card.kind)),
    [lists, kinds]
  )
}

/** The paper's claim mismatches and its unbacked result numbers, read on the project's host. */
function useClaimCards(
  chat: ResearchChatCardChat,
  scope: ResearchChatCardScope,
  enabled: boolean,
  refreshKey: number
): ResearchChatCard[] {
  const reachable = researchRecordsReachable(chat.hostId)
  const wanted = enabled && reachable && (scope.kinds.has('claim') || scope.kinds.has('unbacked'))
  const { hostId, workspaceId, workspacePath, sessionId } = chat
  const read = useCallback(async (): Promise<{
    audit: ResearchClaimsAuditResult | null
    scan: ResearchUnbackedNumbers | null
  }> => {
    const host = { hostId, workspaceId }
    const audit = await researchRecords.claims.audit(host, { workspacePath })
    // Why only with claims: a project with no paper or no claims has no numbers to back.
    const scan = audit.exists ? await researchRecords.claims.scan(host, { workspacePath }) : null
    return { audit, scan }
  }, [hostId, workspaceId, workspacePath])
  const result = useChatCardPoll(
    wanted ? read : null,
    researchRecordsPollMs(hostId, CLAIMS_MS),
    refreshKey
  )
  const chats = useResearchChatCardStore((state) => state.chats)
  const firstSeen = researchChatFirstSeen(chats, sessionId)
  const noteSeen = useResearchChatCardStore((state) => state.noteSeen)
  const seenAt = useCallback((id: string) => firstSeen[id] ?? Date.now(), [firstSeen])
  const cards = useMemo(
    () => [
      ...(scope.kinds.has('claim') ? claimCards(result?.audit ?? null, seenAt) : []),
      ...(scope.kinds.has('unbacked') ? unbackedCards(result?.scan ?? null, seenAt) : [])
    ],
    [result, scope.kinds, seenAt]
  )
  // Their records carry no time, so the first sight of each is its place in the transcript.
  const unseen = cards.filter((card) => firstSeen[card.id] === undefined).map((card) => card.id)
  const unseenKey = unseen.join('\n')
  useEffect(() => {
    if (unseenKey) {
      noteSeen(sessionId, unseenKey.split('\n'))
    }
  }, [unseenKey, noteSeen, sessionId])
  return cards
}

/** Memory candidates that wait for the person, as the harness on the project's host records them. */
function useMemoryCards(
  chat: ResearchChatCardChat,
  scope: ResearchChatCardScope,
  enabled: boolean,
  refreshKey: number
): ResearchChatCard[] {
  const { hostId, workspaceId, workspacePath } = chat
  const tick = useResearchChatCardStore((state) => state.refreshTick)
  const read = useCallback(
    () => listResearchMemory({ hostId, workspaceId, workspacePath }),
    [hostId, workspaceId, workspacePath]
  )
  const wanted = enabled && researchRecordsReachable(hostId) && scope.kinds.has('memory')
  const list = useChatCardPoll(
    wanted ? read : null,
    researchRecordsPollMs(hostId, MEMORY_MS),
    refreshKey + tick
  )
  return useMemo(() => memoryCards(list), [list])
}

/** The Figure agent's finished turns in this chat that the person has not kept or undone. */
function useFigureCards(
  chat: ResearchChatCardChat,
  scope: ResearchChatCardScope,
  enabled: boolean
): ResearchChatCard[] {
  const figures = useFigureTurn((state) => state.figures)
  return useMemo(
    () => (enabled && scope.kinds.has('figure') ? figureCards(figures, chat.sessionId) : []),
    [enabled, scope.kinds, figures, chat.sessionId]
  )
}

/** The selected rebuttal's waiting agent text and paper changes. */
function useRebuttalCards(
  chat: ResearchChatCardChat,
  scope: ResearchChatCardScope,
  enabled: boolean
): ResearchChatCard[] {
  const wanted =
    enabled && (scope.kinds.has('rebuttal-reply') || scope.kinds.has('rebuttal-change'))
  const owner = useMemo(
    () => ({
      hostId: chat.hostId,
      workspaceId: chat.workspaceId,
      workspacePath: chat.workspacePath
    }),
    [chat.hostId, chat.workspaceId, chat.workspacePath]
  )
  const snapshot = useResearchRebuttal((state) => state.snapshot)
  const ownerKey = useResearchRebuttal((state) => state.ownerKey)
  const opened = ownerKey === rebuttalOwnerKey(owner)
  const ours = snapshot !== null && opened
  // Why only when nothing is open: the Rebuttal page opens its own; this reads a project nothing has.
  useEffect(() => {
    if (wanted && !opened) {
      void openRebuttalProject(owner)
    }
  }, [wanted, opened, owner])
  useRebuttalAutoRefresh(owner, wanted && ours)
  return useMemo(() => (wanted && ours ? rebuttalCards(snapshot) : []), [wanted, ours, snapshot])
}

/** The Writing agent's skeleton drafts waiting for confirmation. */
function useSkeletonCards(
  chat: ResearchChatCardChat,
  scope: ResearchChatCardScope,
  enabled: boolean
): ResearchChatCard[] {
  const wanted = enabled && scope.kinds.has('skeleton')
  const { skeletons, refresh } = useResearchWritingSkeletons(chat, wanted)
  // A card that saved the person's lines asks for the file again at once, not at the next poll.
  const tick = useResearchChatCardStore((state) => state.refreshTick)
  useEffect(() => {
    if (wanted && tick > 0) {
      void refresh()
    }
  }, [wanted, tick, refresh])
  return useMemo(() => (wanted ? skeletonCards(skeletons) : []), [wanted, skeletons])
}

/** Wake-ups Aster gave up delivering to this chat, and results kept for closed chats. */
function useWatchCards(
  chat: ResearchChatCardChat,
  scope: ResearchChatCardScope,
  enabled: boolean,
  refreshKey: number
): ResearchChatCard[] {
  const { hostId, workspacePath, workspaceId, sessionId } = chat
  const read = useCallback(
    (): Promise<ResearchRunWatchSummary[]> =>
      listResearchWorkspaceWatches({ hostId, workspaceId }, { workspacePath, all: true }),
    [hostId, workspaceId, workspacePath]
  )
  const watches = useChatCardPoll(
    enabled &&
      researchRecordsReachable(hostId) &&
      (scope.kinds.has('watch') || scope.kinds.has('watch-parked'))
      ? read
      : null,
    researchRecordsPollMs(hostId, WATCHES_MS),
    refreshKey
  )
  const openSessionIds = useAppStore((state) => state.unifiedTabsByWorktree[workspaceId])
  const open = useMemo(
    () => (openSessionIds ? new Set(openSessionIds.map((tab) => tab.entityId)) : NO_SESSIONS),
    [openSessionIds]
  )
  return useMemo(() => {
    const input = { sessionId, openSessionIds: open, adoptsOrphans: scope.adoptsOrphanWatches }
    return [
      ...(scope.kinds.has('watch') ? watchCards(watches ?? [], input) : []),
      ...(scope.kinds.has('watch-parked') ? watchParkedCards(watches ?? [], input) : [])
    ]
  }, [watches, sessionId, open, scope.adoptsOrphanWatches, scope.kinds])
}

/** Everything in this project that waits on the person and belongs in this chat. */
export function useResearchChatCardSources(input: {
  chat: ResearchChatCardChat
  scope: ResearchChatCardScope
  /** The chat is on screen: nothing is read for one that is not. */
  enabled: boolean
  /** Changes when the chat finishes a turn, which is when its agent may have written records. */
  refreshKey: number
}): ResearchChatCard[] {
  const { chat, scope, enabled, refreshKey } = input
  const proposals = useProposalCards(chat, scope, enabled, refreshKey)
  const claims = useClaimCards(chat, scope, enabled, refreshKey)
  const figures = useFigureCards(chat, scope, enabled)
  const rebuttal = useRebuttalCards(chat, scope, enabled)
  const skeletons = useSkeletonCards(chat, scope, enabled)
  const memory = useMemoryCards(chat, scope, enabled, refreshKey)
  const watches = useWatchCards(chat, scope, enabled, refreshKey)
  const graphs = useGraphCards(chat, scope, enabled, refreshKey)
  return useMemo(
    () => [
      ...proposals,
      ...claims,
      ...figures,
      ...rebuttal,
      ...skeletons,
      ...memory,
      ...watches,
      ...graphs
    ],
    [proposals, claims, figures, rebuttal, skeletons, memory, watches, graphs]
  )
}
