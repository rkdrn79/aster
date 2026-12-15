import type { ResearchProposal } from '../../../shared/research/research-proposals'
import { findHomeMirror } from '../mirror/research-mirror-home'
import { researchMirrorStore, type ResearchMirrorStore } from '../mirror/research-mirror-store'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import type { ResearchProjectRoot } from '../research-project-files'
import { proposalAsListed, requireUnchangedRecord } from './research-decision-binding'

type ProposalDecision = {
  experiment: string
  id: string
  decision: 'approved' | 'rejected'
  expectedHash?: string
}

/**
 * Approving a mirror card means registering the mirror: the person's client admits it on the
 * target (`researchMirror.admit`) and this host adopts it (`researchMirror.adopt`), and only then
 * records the approval. An approval with no mirror behind it would tell the agent to run again
 * into the same missing mirror, and the harness keeps pointing at that approved card, so it is
 * refused before anything is recorded. Declining needs no mirror.
 */
async function requireRegisteredMirror(
  proposal: ResearchProposal,
  store: ResearchMirrorStore
): Promise<void> {
  const request = proposal.mirror
  if (!request || proposal.state !== 'pending') {
    return
  }
  const mirror = await findHomeMirror(store, {
    project: request.project.homePath,
    server: request.server
  })
  if (!mirror) {
    throw new ResearchRemoteRefusal(
      `Approving this card registers a mirror on ${request.server}, and none is registered yet, so nothing was recorded. Register it from the card in Aster on your desktop, or on a phone paired with both servers; declining needs nothing else.`
    )
  }
}

/**
 * What a person's proposal decision must pass before the harness records it: the proposal as they
 * saw it (`expectedHash`), and for a mirror card, a mirror that exists.
 */
export async function guardResearchProposalDecision(
  root: ResearchProjectRoot,
  params: ProposalDecision,
  store: ResearchMirrorStore = researchMirrorStore()
): Promise<void> {
  if (params.expectedHash === undefined && params.decision !== 'approved') {
    return
  }
  const proposal = await proposalAsListed(root, params.experiment, params.id)
  requireUnchangedRecord(params.expectedHash, proposal, `Proposal ${params.id}`)
  if (proposal && params.decision === 'approved') {
    await requireRegisteredMirror(proposal, store)
  }
}
