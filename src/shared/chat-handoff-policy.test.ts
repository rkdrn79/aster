import { describe, expect, it } from 'vitest'
import {
  afterLongChatAction,
  CHAT_HANDOFF_MIN_GROWTH_TOKENS,
  decideChatHandoff,
  INITIAL_CHAT_HANDOFF_POLICY_STATE,
  longChatPlan,
  noteChatHandoffTurn,
  type ChatHandoffPolicyState,
  type ChatHandoffTurnFacts
} from './chat-handoff-policy'

const WINDOW = 200_000
const SUMMARY = { longChats: 'compact', handOffAt: '78' }

function turn(usedTokens: number | null, overrides: Partial<ChatHandoffTurnFacts> = {}) {
  return {
    usedTokens,
    windowTokens: usedTokens === null ? null : WINDOW,
    crossedTaskBoundary: true,
    answeredPerson: false,
    ...overrides
  }
}

/** One turn end as the host runs it: note the turn, decide, and act when told to. */
function step(
  state: ChatHandoffPolicyState,
  facts: ChatHandoffTurnFacts,
  settings: unknown = SUMMARY
) {
  const noted = noteChatHandoffTurn(state, facts)
  const decision = decideChatHandoff(settings, noted, facts)
  return { decision, state: decision.act ? afterLongChatAction(noted) : noted }
}

describe('the long chat policy', () => {
  it('acts at the threshold only when the turn crossed a task boundary', () => {
    const start = INITIAL_CHAT_HANDOFF_POLICY_STATE
    expect(step(start, turn(150_000)).decision).toMatchObject({
      act: false,
      reason: 'below-threshold'
    })
    expect(step(start, turn(160_000, { crossedTaskBoundary: false })).decision).toMatchObject({
      act: false,
      reason: 'no-task-boundary'
    })
    expect(step(start, turn(160_000)).decision).toEqual({
      act: true,
      action: 'compact',
      fraction: 0.8
    })
  })

  it('summarizes by default, hands off only when chosen, and leaves the agent alone when asked', () => {
    const start = INITIAL_CHAT_HANDOFF_POLICY_STATE
    // Saved settings from before the field: the old default switch becomes the summary.
    expect(step(start, turn(157_000), {}).decision).toMatchObject({ act: true, action: 'compact' })
    expect(step(start, turn(157_000), { handOffLongChats: true }).decision).toMatchObject({
      act: true,
      action: 'compact'
    })
    expect(step(start, turn(157_000), { longChats: 'handoff' }).decision).toMatchObject({
      act: true,
      action: 'handoff'
    })
    for (const settings of [{ longChats: 'agent' }, { handOffLongChats: false }]) {
      expect(step(start, turn(190_000), settings).decision).toMatchObject({ reason: 'off' })
      expect(longChatPlan(settings)).toBeNull()
    }
    expect(step(start, turn(152_000), { handOffAt: '75' }).decision.act).toBe(true)
    expect(step(start, turn(152_000), { handOffAt: '80' }).decision.act).toBe(false)
    expect(step(start, turn(null)).decision).toMatchObject({ reason: 'usage-unknown' })
  })

  it('waits for 40k tokens of growth after a summary or handoff before acting again', () => {
    let state = step(INITIAL_CHAT_HANDOFF_POLICY_STATE, turn(160_000)).state
    // The first reading after the action sets the baseline, even one still past the point.
    const next = step(state, turn(158_000))
    expect(next.decision).toMatchObject({ act: false, reason: 'too-soon' })
    state = next.state
    expect(state.baselineTokens).toBe(158_000)
    const grown = 158_000 + CHAT_HANDOFF_MIN_GROWTH_TOKENS
    expect(step(state, turn(grown - 1)).decision).toMatchObject({ reason: 'too-soon' })
    expect(step(state, turn(grown)).decision.act).toBe(true)
  })

  it('acts at most twice in a row until the person sends a message', () => {
    let state = INITIAL_CHAT_HANDOFF_POLICY_STATE
    let used = 160_000
    const decisions: boolean[] = []
    for (let index = 0; index < 3; index++) {
      const result = step(state, turn(used))
      decisions.push(result.decision.act)
      state = step(result.state, turn(used)).state
      used += CHAT_HANDOFF_MIN_GROWTH_TOKENS
    }
    expect(decisions).toEqual([true, true, false])
    expect(step(state, turn(used)).decision).toMatchObject({ reason: 'too-many-in-a-row' })
    expect(step(state, turn(used, { answeredPerson: true })).decision.act).toBe(true)
  })
})
