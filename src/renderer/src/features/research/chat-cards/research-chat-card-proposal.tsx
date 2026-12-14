import { useCallback } from 'react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchProposal } from '../../../../../shared/research/research-proposals'
import { EvidenceChip } from '../EvidenceChip'
import { catalogRunReference } from '../use-research-harness-experiment'
import { useResearchProposalDecisions } from '../research-proposal-list-state'
import { ResearchProposalRow } from '../research-proposal-row'
import { useResearchRecords } from '../research-records-store'
import { RAISED_CARD } from '../research-surface-classes'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import type { ResearchChatCardProps } from './research-chat-card-types'

/** "Approved “Rerun with seed 2”", from the decision the page's own function recorded. */
export function proposalReceiptText(proposal: ResearchProposal): string {
  return proposal.state === 'rejected' || proposal.decision?.decision === 'rejected'
    ? translate('research.chatCards.proposal.rejected', 'Rejected “{{title}}”', {
        title: proposal.title
      })
    : translate('research.chatCards.proposal.approved', 'Approved “{{title}}”', {
        title: proposal.title
      })
}

/**
 * A Run an agent proposes, with the page's own row: the exact command, why, Approve and Reject.
 * Deciding goes through the same call the Experiment page makes, which also tells the agent.
 */
export function ResearchChatProposalCard({
  card,
  decided
}: ResearchChatCardProps<'proposal'>): React.JSX.Element {
  const { proposal, experiment } = card.data
  const runs = useResearchRecords((state) => state.document?.runs)
  const runName = useCallback(
    (reference: string) =>
      runs?.find((run) => catalogRunReference(run) === reference)?.name ?? reference,
    [runs]
  )
  const decisions = useResearchProposalDecisions(experiment, (next) =>
    decided(proposalReceiptText(next))
  )
  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.proposal.label', 'Run proposal')}
      at={card.at}
      // Why a Plan: nothing has run; the card waits on the person's decision.
      evidence={<EvidenceChip phase="Plan" stage="proposed" />}
    >
      <ul className={cn(RAISED_CARD, 'px-4')}>
        <ResearchProposalRow
          proposal={proposal}
          decisions={decisions}
          runName={runName}
          onImplement={() => decisions.handToWorkbench(proposal, [])}
        />
      </ul>
    </ResearchChatCardFrame>
  )
}
