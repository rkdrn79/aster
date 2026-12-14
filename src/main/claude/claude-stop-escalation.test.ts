import { describe, expect, it } from 'vitest'
import {
  CLAUDE_REPEAT_STOP_WINDOW_MS,
  claudeStopRepeats,
  noteClaudeStopInterrupt
} from './claude-stop-escalation'
import type { ClaudeSession } from './claude-structured-session-state'

type InFlight = {
  translator: { currentTurnId: string | null }
  dispatchWaiters: unknown[]
  dispatchSequence: number
}

// Only what Claude has in flight and its newest send are read. `state` is the same object, for the
// test to move Claude along.
function claudeWith(
  currentTurnId: string | null,
  unanswered = 0
): { claude: ClaudeSession; state: InFlight } {
  const state: InFlight = {
    translator: { currentTurnId },
    dispatchWaiters: Array.from({ length: unanswered }, () => ({})),
    dispatchSequence: 1
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the escalation reads only `translator.currentTurnId`, `dispatchWaiters` and `dispatchSequence`, and keys its marks by the session's identity.
  return { claude: state as unknown as ClaudeSession, state }
}

const AT = 1_000_000

describe('a second Stop of the same Claude request', () => {
  it('ends the child when it follows the first within the window, with that turn still running', () => {
    const { claude } = claudeWith('turn-1')
    expect(claudeStopRepeats(claude, AT)).toBe(false)
    noteClaudeStopInterrupt(claude, AT)

    expect(claudeStopRepeats(claude, AT + 1)).toBe(true)
    expect(claudeStopRepeats(claude, AT + CLAUDE_REPEAT_STOP_WINDOW_MS)).toBe(true)
  })

  it('interrupts again, keeping the child, once the window has passed', () => {
    const { claude } = claudeWith('turn-1')
    noteClaudeStopInterrupt(claude, AT)

    expect(claudeStopRepeats(claude, AT + CLAUDE_REPEAT_STOP_WINDOW_MS + 1)).toBe(false)
  })

  it('starts over once the stopped turn ended, or a newer send or turn is what runs', () => {
    const ended = claudeWith('turn-1')
    noteClaudeStopInterrupt(ended.claude, AT)
    ended.state.translator.currentTurnId = null
    expect(claudeStopRepeats(ended.claude, AT + 1)).toBe(false)

    const newerTurn = claudeWith('turn-1')
    noteClaudeStopInterrupt(newerTurn.claude, AT)
    newerTurn.state.translator.currentTurnId = 'turn-2'
    expect(claudeStopRepeats(newerTurn.claude, AT + 1)).toBe(false)

    const newerSend = claudeWith('turn-1', 1)
    noteClaudeStopInterrupt(newerSend.claude, AT)
    newerSend.state.dispatchSequence += 1
    expect(claudeStopRepeats(newerSend.claude, AT + 1)).toBe(false)
  })

  it('counts a turn the stopped send opened after its echo as the same request', () => {
    const { claude, state } = claudeWith(null, 1)
    noteClaudeStopInterrupt(claude, AT)
    expect(claudeStopRepeats(claude, AT + 1)).toBe(true)

    state.translator.currentTurnId = 'turn-1'
    state.dispatchWaiters = []
    expect(claudeStopRepeats(claude, AT + 2)).toBe(true)
  })

  it('never escalates on a child no Stop reached', () => {
    expect(claudeStopRepeats(undefined, AT)).toBe(false)
    expect(claudeStopRepeats(claudeWith('turn-1').claude, AT)).toBe(false)
  })
})
