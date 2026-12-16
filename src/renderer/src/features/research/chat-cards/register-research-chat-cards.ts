import { ResearchChatClaimCard, ResearchChatUnbackedCard } from './research-chat-card-claims'
import { ResearchChatFigureCard } from './research-chat-card-figure'
import { ResearchChatGraphCard, ResearchChatGraphNodeCard } from './research-chat-card-graph'
import { ResearchChatMemoryCard } from './research-chat-card-memory'
import { ResearchChatMirrorCard } from './research-chat-card-mirror'
import { ResearchChatPlacementCard } from './research-chat-card-placement'
import { ResearchChatProposalCard } from './research-chat-card-proposal'
import {
  ResearchChatRebuttalChangeCard,
  ResearchChatRebuttalReplyCard
} from './research-chat-card-rebuttal'
import { registerResearchChatCard } from './research-chat-card-registry'
import { ResearchChatSkeletonCard } from './research-chat-card-skeleton'
import { ResearchChatWatchCard } from './research-chat-card-watch'
import { ResearchChatWatchParkedCard } from './research-chat-card-watch-parked'

let registered = false

/** Registers how each built-in kind of card draws. Safe to call again. */
export function registerResearchChatCards(): void {
  if (registered) {
    return
  }
  registered = true
  registerResearchChatCard('proposal', ResearchChatProposalCard)
  registerResearchChatCard('placement', ResearchChatPlacementCard)
  registerResearchChatCard('mirror', ResearchChatMirrorCard)
  registerResearchChatCard('claim', ResearchChatClaimCard)
  registerResearchChatCard('unbacked', ResearchChatUnbackedCard)
  registerResearchChatCard('figure', ResearchChatFigureCard)
  registerResearchChatCard('rebuttal-reply', ResearchChatRebuttalReplyCard)
  registerResearchChatCard('rebuttal-change', ResearchChatRebuttalChangeCard)
  registerResearchChatCard('skeleton', ResearchChatSkeletonCard)
  registerResearchChatCard('memory', ResearchChatMemoryCard)
  registerResearchChatCard('watch', ResearchChatWatchCard)
  registerResearchChatCard('watch-parked', ResearchChatWatchParkedCard)
  registerResearchChatCard('graph', ResearchChatGraphCard)
  registerResearchChatCard('graph-node', ResearchChatGraphNodeCard)
}
