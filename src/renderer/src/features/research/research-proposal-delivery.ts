import { translate } from '@/i18n/i18n'
import type { ResearchProposal } from '../../../../shared/research/research-proposals'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import {
  recordedAgentTarget,
  sendAgentReviewMessage,
  sendToResearchChat,
  type AgentReviewOutcome
} from './research-agent-review-launch'
import { buildProposalDecisionMessage } from './research-agent-review-prompt'
import { sendToExperimentChat } from './research-experiment-agent-chat'
import { researchErrorText } from './research-error-text'
import { projectHarnessCli } from './research-project-harness-cli'
import { RESEARCH_SKILLS } from './research-skill-pointers'

export type ProposalDelivery =
  | { state: 'sent'; to: string }
  | { state: 'no-session' }
  | { state: 'failed'; message: string }

async function decisionMessage(hostId: string, proposal: ResearchProposal): Promise<string> {
  if (!proposal.decision) {
    throw new Error('This proposal has no decision to send.')
  }
  return buildProposalDecisionMessage({
    proposal,
    decision: proposal.decision.decision,
    note: proposal.decision.note,
    cli: await projectHarnessCli(hostId)
  })
}

/** Tells the agent that proposed `proposal` a message when its session is still open. */
export async function deliverToProposingAgent(
  workspaceId: string,
  proposal: ResearchProposal,
  message: () => Promise<string>
): Promise<ProposalDelivery> {
  const found = recordedAgentTarget(workspaceId, proposal.agent)
  if (!found) {
    return { state: 'no-session' }
  }
  try {
    const outcome = await sendAgentReviewMessage(found.workspaceId, found.target, await message())
    return outcome.ok
      ? { state: 'sent', to: found.target.tabTitle || 'the proposing agent' }
      : { state: 'failed', message: outcome.message }
  } catch (cause) {
    return { state: 'failed', message: researchErrorText(cause) }
  }
}

/** Tells the proposing agent about the user's decision when its session is still open. */
export function deliverProposalDecision(
  experiment: ExperimentRecord,
  proposal: ResearchProposal
): Promise<ProposalDelivery> {
  return deliverToProposingAgent(experiment.workspaceId, proposal, () =>
    decisionMessage(experiment.hostId, proposal)
  )
}

/** Hands an approved config-only proposal to the Experiment's docked chat to launch. */
export async function sendApprovedProposalToExperimentChat(
  experiment: ExperimentRecord,
  proposal: ResearchProposal
): Promise<AgentReviewOutcome> {
  try {
    return await sendToExperimentChat(
      experiment,
      await decisionMessage(experiment.hostId, proposal)
    )
  } catch (cause) {
    return { ok: false, message: researchErrorText(cause) }
  }
}

/**
 * Hands an approved proposal to the chat the person approved it in, so the Run starts where they
 * are instead of in the Experiment's own chat.
 */
export async function sendApprovedProposalToChat(
  experiment: ExperimentRecord,
  proposal: ResearchProposal,
  chat: { workspaceId: string; sessionId: string }
): Promise<AgentReviewOutcome> {
  try {
    const sent = await sendToResearchChat(
      chat.workspaceId,
      chat.sessionId,
      await decisionMessage(experiment.hostId, proposal),
      RESEARCH_SKILLS.runs
    )
    return (
      sent ?? {
        ok: false,
        message: translate('research.proposals.chatNotOpen', 'This chat is not open.')
      }
    )
  } catch (cause) {
    return { ok: false, message: researchErrorText(cause) }
  }
}
