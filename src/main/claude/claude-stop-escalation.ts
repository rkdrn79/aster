// A Stop interrupts Claude's turn and keeps its process: background shells and subagents run inside
// that process, so they live on, and the next send reaches the same child. A second Stop of the same
// request within a few seconds is how a person escalates a stop that did not take; that one ends the
// child (`stopEndsSession`), as a refused or unanswered interrupt already does.

import { claudeRequestInFlight } from './claude-request-end-wait'
import type { ClaudeSession } from './claude-structured-session-state'

// The adapter takes its Stop hooks from here: what a Stop waits on is `claudeStoppedRequestEndWait`.
export { claudeStoppedRequestEndWait } from './claude-request-end-wait'

/** How soon a second Stop must follow the first to end the child. */
export const CLAUDE_REPEAT_STOP_WINDOW_MS = 5_000

type ClaudeStopMark = {
  at: number
  /** The turn Claude had open when the interrupt went out; null before the echo opened one. */
  turnId: string | null
  /** The newest send then: a turn it opens after the echo is still the one that Stop meant. */
  dispatchSequence: number
}

const marks = new WeakMap<ClaudeSession, ClaudeStopMark>()

/** A Stop's interrupt is about to go out to this child. */
export function noteClaudeStopInterrupt(session: ClaudeSession, now = Date.now()): void {
  marks.set(session, {
    at: now,
    turnId: session.translator?.currentTurnId ?? null,
    dispatchSequence: session.dispatchSequence
  })
}

/** Whether a Stop now repeats one sent to this child within the window, with the request that Stop
 *  meant still in flight. A newer send, or a turn that ended, starts over. */
export function claudeStopRepeats(session: ClaudeSession | undefined, now = Date.now()): boolean {
  const mark = session ? marks.get(session) : undefined
  if (!session || !mark || now - mark.at > CLAUDE_REPEAT_STOP_WINDOW_MS) {
    return false
  }
  if (!claudeRequestInFlight(session)) {
    return false
  }
  if (session.dispatchSequence !== mark.dispatchSequence) {
    return false
  }
  return mark.turnId === null || session.translator?.currentTurnId === mark.turnId
}
