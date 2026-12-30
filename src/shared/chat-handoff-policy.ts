// What Aster does with a long chat (Aster v2 §4.3): at a task boundary past the person's point, the
// chat summarizes itself in place (the agent's own compaction) by default, or continues in a fresh
// provider session when the person chose that. Thresholds are context fractions, never token
// counts, since windows differ (200k, 1M). The numbers themselves live in CLAUDE_CONTEXT_POLICY
// (claude-token-saving.ts), shared with the hook runtime; these names point at them for the policy.

import {
  CLAUDE_CONTEXT_POLICY,
  normalizeClaudeTokenSaving,
  type LongChatAction
} from './claude-token-saving'

/** From here tool output is trimmed harder and whole-file reads are limited. */
export const CONTEXT_TRIM_FRACTION = CLAUDE_CONTEXT_POLICY.trimHarder
/** Where a long chat is acted on at a task boundary unless the user picked another point. */
export const CONTEXT_HANDOFF_DEFAULT_FRACTION = CLAUDE_CONTEXT_POLICY.handoffDefault
/** Past this the provider's own summary is near; PreCompact and SessionStart(compact) take over. */
export const CONTEXT_HARD_FRACTION = CLAUDE_CONTEXT_POLICY.hard
/** A second summary or handoff waits until the context has grown this much since the last one. */
export const CHAT_HANDOFF_MIN_GROWTH_TOKENS = 40_000
/** Summaries or handoffs with no message from the person between them. */
export const CHAT_HANDOFF_MAX_IN_A_ROW = 2

/** What Aster itself does; `agent` (the provider's own auto-summary decides) has no plan. */
export type LongChatPlanAction = Exclude<LongChatAction, 'agent'>

export type LongChatPlan = { action: LongChatPlanAction; threshold: number }

export type ChatHandoffPolicyState = {
  /** The first context reading after the last action; null until one arrives or with none yet. */
  baselineTokens: number | null
  /** Whether Aster summarized or handed this chat off before, so `baselineTokens` is owed. */
  acted: boolean
  /** Actions since the person last sent a message. */
  inARow: number
}

export const INITIAL_CHAT_HANDOFF_POLICY_STATE: ChatHandoffPolicyState = {
  baselineTokens: null,
  acted: false,
  inARow: 0
}

/** What a finished turn tells the policy. */
export type ChatHandoffTurnFacts = {
  usedTokens: number | null
  windowTokens: number | null
  /** A harness record changed during the turn: a Run launched or finished, a claim was added, a
   *  review or proposal was decided. */
  crossedTaskBoundary: boolean
  /** The person sent a message since Aster last acted: not a wake-up, a seed or a command. */
  answeredPerson: boolean
}

export type ChatHandoffSkipReason =
  | 'off'
  | 'usage-unknown'
  | 'below-threshold'
  | 'no-task-boundary'
  | 'too-soon'
  | 'too-many-in-a-row'

export type ChatHandoffDecision =
  | { act: true; action: LongChatPlanAction; fraction: number }
  | { act: false; reason: ChatHandoffSkipReason; fraction: number | null }

/** The person's Long chats choice; null when the agent's own auto-summary is left to decide. */
export function longChatPlan(settings: unknown): LongChatPlan | null {
  const { longChats, handOffAt } = normalizeClaudeTokenSaving(settings)
  return longChats === 'agent' ? null : { action: longChats, threshold: Number(handOffAt) / 100 }
}

export function contextFraction(facts: Pick<ChatHandoffTurnFacts, 'usedTokens' | 'windowTokens'>) {
  const { usedTokens, windowTokens } = facts
  return usedTokens !== null && windowTokens !== null && windowTokens > 0
    ? usedTokens / windowTokens
    : null
}

/** The state a finished turn leaves, before the decision reads it. */
export function noteChatHandoffTurn(
  state: ChatHandoffPolicyState,
  facts: ChatHandoffTurnFacts
): ChatHandoffPolicyState {
  return {
    ...state,
    inARow: facts.answeredPerson ? 0 : state.inARow,
    baselineTokens:
      state.acted && state.baselineTokens === null ? facts.usedTokens : state.baselineTokens
  }
}

/** Whether this turn's end summarizes or hands the chat off, read from the state
 *  `noteChatHandoffTurn` left. */
export function decideChatHandoff(
  settings: unknown,
  state: ChatHandoffPolicyState,
  facts: ChatHandoffTurnFacts
): ChatHandoffDecision {
  const fraction = contextFraction(facts)
  const plan = longChatPlan(settings)
  if (plan === null) {
    return { act: false, reason: 'off', fraction }
  }
  if (fraction === null || facts.usedTokens === null) {
    return { act: false, reason: 'usage-unknown', fraction }
  }
  if (fraction < plan.threshold) {
    return { act: false, reason: 'below-threshold', fraction }
  }
  if (!facts.crossedTaskBoundary) {
    return { act: false, reason: 'no-task-boundary', fraction }
  }
  if (state.inARow >= CHAT_HANDOFF_MAX_IN_A_ROW) {
    return { act: false, reason: 'too-many-in-a-row', fraction }
  }
  if (
    state.acted &&
    (state.baselineTokens === null ||
      facts.usedTokens - state.baselineTokens < CHAT_HANDOFF_MIN_GROWTH_TOKENS)
  ) {
    return { act: false, reason: 'too-soon', fraction }
  }
  return { act: true, action: plan.action, fraction }
}

/** The state right after a summary or handoff: the next reading becomes the baseline. */
export function afterLongChatAction(state: ChatHandoffPolicyState): ChatHandoffPolicyState {
  return { baselineTokens: null, acted: true, inARow: state.inARow + 1 }
}
