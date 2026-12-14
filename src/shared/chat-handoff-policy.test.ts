import { describe, expect, it } from 'vitest'
import {
  afterChatHandoff,
  CHAT_HANDOFF_MIN_GROWTH_TOKENS,
  decideChatHandoff,
  INITIAL_CHAT_HANDOFF_POLICY_STATE,
  noteChatHandoffTurn,
  type ChatHandoffPolicyState,
  type ChatHandoffTurnFacts
} from './chat-handoff-policy'

const WINDOW = 200_000
const ON = { handOffLongChats: true, handOffAt: '78' }

function turn(usedTokens: number | null, overrides: Partial<ChatHandoffTurnFacts> = {}) {
  return {
    usedTokens,
    windowTokens: usedTokens === null ? null : WINDOW,
    crossedTaskBoundary: true,
    answeredPerson: false,
    ...overrides
  }
}

/** One turn end as the host runs it: note the turn, decide, and hand off when told to. */
function step(state: ChatHandoffPolicyState, facts: ChatHandoffTurnFacts, settings: unknown = ON) {
  const noted = noteChatHandoffTurn(state, facts)
  const decision = decideChatHandoff(settings, noted, facts)
  return { decision, state: decision.handOff ? afterChatHandoff(noted) : noted }
}

describe('the chat handoff policy', () => {
  it('hands off at the threshold only when the turn crossed a task boundary', () => {
    const start = INITIAL_CHAT_HANDOFF_POLICY_STATE
    expect(step(start, turn(150_000)).decision).toMatchObject({
      handOff: false,
      reason: 'below-threshold'
    })
    expect(step(start, turn(160_000, { crossedTaskBoundary: false })).decision).toMatchObject({
      handOff: false,
      reason: 'no-task-boundary'
    })
    expect(step(start, turn(160_000)).decision).toEqual({ handOff: true, fraction: 0.8 })
  })

  it('follows the setting: off, and the chosen point', () => {
    const start = INITIAL_CHAT_HANDOFF_POLICY_STATE
    expect(step(start, turn(190_000), { handOffLongChats: false }).decision).toMatchObject({
      reason: 'off'
    })
    expect(step(start, turn(152_000), { handOffAt: '75' }).decision.handOff).toBe(true)
    expect(step(start, turn(152_000), { handOffAt: '80' }).decision.handOff).toBe(false)
    // Saved settings from before the field default to on at 78%.
    expect(step(start, turn(157_000), {}).decision.handOff).toBe(true)
    expect(step(start, turn(null)).decision).toMatchObject({ reason: 'usage-unknown' })
  })

  it('waits for 40k tokens of growth in the fresh session before another handoff', () => {
    let state = step(INITIAL_CHAT_HANDOFF_POLICY_STATE, turn(160_000)).state
    // The seed turn sets the baseline; the fresh session is already past the point.
    const seed = step(state, turn(158_000))
    expect(seed.decision).toMatchObject({ handOff: false, reason: 'too-soon' })
    state = seed.state
    expect(state.baselineTokens).toBe(158_000)
    const grown = 158_000 + CHAT_HANDOFF_MIN_GROWTH_TOKENS
    expect(step(state, turn(grown - 1)).decision).toMatchObject({ reason: 'too-soon' })
    expect(step(state, turn(grown)).decision.handOff).toBe(true)
  })

  it('allows at most two handoffs in a row until the person sends a message', () => {
    let state = INITIAL_CHAT_HANDOFF_POLICY_STATE
    let used = 160_000
    const decisions: boolean[] = []
    for (let index = 0; index < 3; index++) {
      const result = step(state, turn(used))
      decisions.push(result.decision.handOff)
      state = step(result.state, turn(used)).state
      used += CHAT_HANDOFF_MIN_GROWTH_TOKENS
    }
    expect(decisions).toEqual([true, true, false])
    expect(step(state, turn(used)).decision).toMatchObject({ reason: 'too-many-in-a-row' })
    expect(step(state, turn(used, { answeredPerson: true })).decision.handOff).toBe(true)
  })
})
