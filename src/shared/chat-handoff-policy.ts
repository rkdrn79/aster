// When a long chat continues in a fresh provider session (Aster v2 §4.3). Thresholds are context
// fractions, never token counts, since windows differ (200k, 1M). The numbers themselves live in
// CLAUDE_CONTEXT_POLICY (claude-token-saving.ts), shared with the hook runtime; these names point at
// them for the handoff code.

import {
  CLAUDE_CONTEXT_POLICY,
  normalizeClaudeTokenSaving,
  type ClaudeTokenSavingSettings
} from './claude-token-saving'

/** From here tool output is trimmed harder and whole-file reads are limited. */
export const CONTEXT_TRIM_FRACTION = CLAUDE_CONTEXT_POLICY.trimHarder
/** Where a chat hands off at a task boundary unless the user picked another point. */
export const CONTEXT_HANDOFF_DEFAULT_FRACTION = CLAUDE_CONTEXT_POLICY.handoffDefault
/** Past this the provider's own summary is near; PreCompact and SessionStart(compact) take over. */
export const CONTEXT_HARD_FRACTION = CLAUDE_CONTEXT_POLICY.hard
/** A second handoff waits until the fresh session has grown this much. */
export const CHAT_HANDOFF_MIN_GROWTH_TOKENS = 40_000
/** Handoffs with no message from the person between them. */
export const CHAT_HANDOFF_MAX_IN_A_ROW = 2

export type ChatHandoffPolicyState = {
  /** The first context reading after the last handoff; null until one arrives or with none yet. */
  baselineTokens: number | null
  /** Whether this chat handed off before, so `baselineTokens` is owed. */
  handedOff: boolean
  /** Handoffs since the person last sent a message. */
  inARow: number
}

export const INITIAL_CHAT_HANDOFF_POLICY_STATE: ChatHandoffPolicyState = {
  baselineTokens: null,
  handedOff: false,
  inARow: 0
}

/** What a finished turn tells the policy. */
export type ChatHandoffTurnFacts = {
  usedTokens: number | null
  windowTokens: number | null
  /** A harness record changed during the turn: a Run launched or finished, a claim was added, a
   *  review or proposal was decided. */
  crossedTaskBoundary: boolean
  /** The turn answered a message the person typed, not a wake-up or a handoff seed. */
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
  | { handOff: true; fraction: number }
  | { handOff: false; reason: ChatHandoffSkipReason; fraction: number | null }

export function chatHandoffThreshold(settings: unknown): number | null {
  const normalized: ClaudeTokenSavingSettings = normalizeClaudeTokenSaving(settings)
  return normalized.handOffLongChats ? Number(normalized.handOffAt) / 100 : null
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
      state.handedOff && state.baselineTokens === null ? facts.usedTokens : state.baselineTokens
  }
}

/** Whether this turn's end hands the chat off, read from the state `noteChatHandoffTurn` left. */
export function decideChatHandoff(
  settings: unknown,
  state: ChatHandoffPolicyState,
  facts: ChatHandoffTurnFacts
): ChatHandoffDecision {
  const fraction = contextFraction(facts)
  const threshold = chatHandoffThreshold(settings)
  if (threshold === null) {
    return { handOff: false, reason: 'off', fraction }
  }
  if (fraction === null || facts.usedTokens === null) {
    return { handOff: false, reason: 'usage-unknown', fraction }
  }
  if (fraction < threshold) {
    return { handOff: false, reason: 'below-threshold', fraction }
  }
  if (!facts.crossedTaskBoundary) {
    return { handOff: false, reason: 'no-task-boundary', fraction }
  }
  if (state.inARow >= CHAT_HANDOFF_MAX_IN_A_ROW) {
    return { handOff: false, reason: 'too-many-in-a-row', fraction }
  }
  if (
    state.handedOff &&
    (state.baselineTokens === null ||
      facts.usedTokens - state.baselineTokens < CHAT_HANDOFF_MIN_GROWTH_TOKENS)
  ) {
    return { handOff: false, reason: 'too-soon', fraction }
  }
  return { handOff: true, fraction }
}

/** The state right after a handoff: the fresh session's first reading becomes the baseline. */
export function afterChatHandoff(state: ChatHandoffPolicyState): ChatHandoffPolicyState {
  return { baselineTokens: null, handedOff: true, inARow: state.inARow + 1 }
}
