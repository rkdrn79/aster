import {
  buildReviewerChallengePrompt,
  buildReviewerOpenPrompt as buildSharedReviewerOpenPrompt,
  buildReviewerPredictPrompt as buildSharedReviewerPredictPrompt,
  reviewerBrief as sharedReviewerBrief,
  reviewerRepliesContext as sharedReviewerRepliesContext,
  type ReviewerPromptSnapshot
} from '../../../../shared/research/worker-prompts/rebuttal-reviewer-prompts'
import { rebuttalAbsolutePath } from './research-rebuttal-files'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'

// Prompts for the agent that plays one reviewer. They are the quality-sensitive part of the
// simulation and live in shared (worker-prompts/rebuttal-reviewer-prompts.ts), so the host that
// starts a reviewer from the phone writes the same brief; the author-side prompts are in
// research-rebuttal-agent-prompts.ts. This file only says where the snapshot's files are here.

export { buildReviewerChallengePrompt }

function promptSnapshot(snapshot: RebuttalSnapshot): ReviewerPromptSnapshot {
  return {
    bundle: snapshot.bundle,
    reviews: snapshot.reviews,
    followUps: snapshot.followUps,
    folderPath: rebuttalAbsolutePath(snapshot.owner, snapshot.directory)
  }
}

/** Who this agent plays, what it read, and what it must never do. */
export function reviewerBrief(snapshot: RebuttalSnapshot, reviewerId: string): string[] {
  return sharedReviewerBrief(promptSnapshot(snapshot), reviewerId)
}

/**
 * The first message of a reviewer chat: the brief, and either a short in-character introduction
 * or, when the chat starts with a request, that request instead.
 */
export function buildReviewerOpenPrompt(
  snapshot: RebuttalSnapshot,
  reviewerId: string,
  firstRequest?: string
): string {
  return buildSharedReviewerOpenPrompt(promptSnapshot(snapshot), reviewerId, firstRequest)
}

/**
 * Asks this reviewer what it would raise next after reading the replies; the result is saved as
 * records through the harness and decided by the person on the Rebuttal page.
 */
export function buildReviewerPredictPrompt(snapshot: RebuttalSnapshot, reviewerId: string): string {
  return buildSharedReviewerPredictPrompt(promptSnapshot(snapshot), reviewerId)
}

/** What the current replies say, added to a message when they changed since the last one sent. */
export function reviewerRepliesContext(
  snapshot: RebuttalSnapshot,
  reviewerId: string
): string | null {
  return sharedReviewerRepliesContext(promptSnapshot(snapshot), reviewerId)
}
