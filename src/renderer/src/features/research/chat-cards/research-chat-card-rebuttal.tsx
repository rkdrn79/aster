import { translate } from '@/i18n/i18n'
import { ResearchRebuttalPaperChangeCard } from '../ResearchRebuttalPaperChangeCard'
import { ResearchRebuttalProposalCard } from '../ResearchRebuttalProposalCard'
import { researchErrorText } from '../research-error-text'
import {
  approveRebuttalPaperChange,
  rejectRebuttalPaperChange
} from '../research-rebuttal-paper-changes'
import {
  acceptRebuttalProposal,
  discardRebuttalProposal
} from '../research-rebuttal-reply-mutations'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import type { ResearchChatCardChat, ResearchChatCardProps } from './research-chat-card-types'

/** Runs a rebuttal write and turns a failure into the line the card shows beside it. */
async function attempt(task: () => Promise<unknown>): Promise<string | null> {
  try {
    await task()
    return null
  } catch (cause) {
    return researchErrorText(cause)
  }
}

function owner(chat: ResearchChatCardChat) {
  return { hostId: chat.hostId, workspaceId: chat.workspaceId, workspacePath: chat.workspacePath }
}

/**
 * Agent text for a reply that waits for the person, with the Rebuttal page's own card. Accept
 * takes it into the reply; Discard keeps the reply as it is. Both are the page's writes.
 */
export function ResearchChatRebuttalReplyCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'rebuttal-reply'>): React.JSX.Element {
  const { proposal, current } = card.data
  const decide = async (accept: boolean): Promise<string | null> => {
    const failure = await attempt(() =>
      accept
        ? acceptRebuttalProposal(owner(chat), proposal.id)
        : discardRebuttalProposal(owner(chat), proposal.id)
    )
    if (!failure) {
      decided(
        accept
          ? translate(
              'research.chatCards.rebuttal.replyAccepted',
              'Took the suggested change into reply {{slot}}',
              { slot: proposal.slot }
            )
          : translate(
              'research.chatCards.rebuttal.replyDiscarded',
              'Discarded the suggested change to reply {{slot}}',
              { slot: proposal.slot }
            )
      )
    }
    return failure
  }
  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.rebuttal.replyLabel', 'Rebuttal reply')}
      at={card.at}
    >
      <ResearchRebuttalProposalCard
        proposal={proposal}
        current={current}
        readOnly={false}
        onAccept={() => decide(true)}
        onDiscard={() => decide(false)}
      />
    </ResearchChatCardFrame>
  )
}

/** A manuscript edit proposed for a concern, applied to the paper only on Approve. */
export function ResearchChatRebuttalChangeCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'rebuttal-change'>): React.JSX.Element {
  const { change } = card.data
  const decide = async (approve: boolean): Promise<string | null> => {
    const failure = await attempt(() =>
      approve
        ? approveRebuttalPaperChange(owner(chat), change.id)
        : rejectRebuttalPaperChange(owner(chat), change.id)
    )
    if (!failure) {
      decided(
        approve
          ? translate(
              'research.chatCards.rebuttal.changeApproved',
              'Applied a rebuttal change to {{file}}',
              { file: change.file }
            )
          : translate(
              'research.chatCards.rebuttal.changeRejected',
              'Rejected a rebuttal change to {{file}}',
              { file: change.file }
            )
      )
    }
    return failure
  }
  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.rebuttal.changeLabel', 'Rebuttal paper change')}
      at={card.at}
    >
      <ResearchRebuttalPaperChangeCard
        change={change}
        readOnly={false}
        onApprove={() => decide(true)}
        onReject={() => decide(false)}
        onOpen={null}
      />
    </ResearchChatCardFrame>
  )
}
