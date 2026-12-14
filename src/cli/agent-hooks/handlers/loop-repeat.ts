// The loop guard's repeat detectors, after Hermes Agent `agent/tool_guardrails.py` (MIT, see
// guardrail-text.ts): consecutive identical calls with identical results, a repeating cycle of
// two to four calls (A-B-A-B), and the same side-effecting call succeeding again and again. Pure
// functions over the per-scope `RepeatState` kept in the session file.
import { isRecord, type HookInput, type RepeatState } from '../hook-types'
import { WRITE_TOOLS, toolName } from '../tool-targets'
import { fingerprint, stableJson } from './call-signature'
import {
  CYCLE_HISTORY,
  CYCLE_MAX_PERIOD,
  NOTICE_AT,
  PERSON_NOTICE_AT,
  STEER_AT,
  type RepeatKind
} from './guardrail-text'

export type CallFacts = {
  sig: string
  /** Fingerprint of what the call returned (or its error). */
  result: string
  /** A status poll or sleep: an unchanged result is expected, so only cycles with other calls count. */
  poller: boolean
  failed: boolean
  /** Result fingerprint without identifiers, for tools whose success has an effect; else undefined. */
  replay?: string
}

export type RepeatFinding = {
  kind: RepeatKind
  count: number
  period: number
  steer: boolean
  /** The count at which the person hears about it, once. */
  person: boolean
}

const IDENTIFIER_KEYS = new Set([
  'id',
  'ids',
  'uuid',
  'guid',
  'url',
  'uri',
  'href',
  'link',
  'etag',
  'timestamp',
  'created',
  'updated'
])
const IDENTIFIER_SUFFIXES = ['_id', '_ids', '_url', '_uri', '_at', '_ts', 'Id', 'Ids', 'Url', 'At']
const READ_ONLY_MCP_NAME = /get|list|read|search|fetch|status|describe|query|find|show|view/i

function isIdentifierKey(key: string): boolean {
  return (
    IDENTIFIER_KEYS.has(key.toLowerCase()) ||
    IDENTIFIER_SUFFIXES.some((suffix) => key.endsWith(suffix))
  )
}

function withoutIdentifiers(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withoutIdentifiers)
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !isIdentifierKey(key))
        .map(([key, entry]) => [key, withoutIdentifiers(entry)])
    )
  }
  return value
}

/** Whether a repeated success of this call duplicates an effect (a write, a subagent, a message). */
export function tracksReplay(input: HookInput): boolean {
  const name = toolName(input)
  if (WRITE_TOOLS.has(name) || name === 'Task' || name === 'Agent' || name === 'SendMessage') {
    return true
  }
  return name.startsWith('mcp__') && !READ_ONLY_MCP_NAME.test(name)
}

/** The result with identifiers removed, so a re-posted comment still matches its predecessor. */
export function replayFingerprint(input: HookInput): string {
  const response = input.tool_response
  return fingerprint(
    typeof response === 'string' ? response : stableJson(withoutIdentifiers(response))
  )
}

function callKey(entry: string): string {
  return entry.slice(0, entry.lastIndexOf('|'))
}

function isPoller(entry: string): boolean {
  return entry.endsWith('|1')
}

/** The shortest period of two to four calls that repeated at least `NOTICE_AT` laps, ending at the latest call. */
function detectCycle(history: readonly string[]): { period: number; laps: number } | undefined {
  for (let period = 2; period <= CYCLE_MAX_PERIOD; period++) {
    if (history.length < period * NOTICE_AT) {
      continue
    }
    const lastLap = history.length - period
    let laps = 1
    for (;;) {
      const base = history.length - period * (laps + 1)
      const same =
        base >= 0 &&
        Array.from({ length: period }, (_, offset) => offset).every(
          (offset) => callKey(history[base + offset]) === callKey(history[lastLap + offset])
        )
      if (!same) {
        break
      }
      laps += 1
    }
    if (laps < NOTICE_AT) {
      continue
    }
    const lap = history.slice(lastLap)
    // A cycle of pollers alone is waiting; a lap of one repeated call is the streak's job.
    if (lap.every(isPoller) || new Set(lap.map(callKey)).size < 2) {
      continue
    }
    return { period, laps }
  }
  return undefined
}

function reached(count: number): { steer: boolean; person: boolean } | undefined {
  return count === NOTICE_AT || count === STEER_AT || count === PERSON_NOTICE_AT
    ? { steer: count >= STEER_AT, person: count === PERSON_NOTICE_AT }
    : undefined
}

/**
 * Records one finished call and says whether it completes a repeat worth a note. A note goes out
 * at the third and fifth repeat (notice, then steer) and, once more, at the eighth with a notice
 * to the person; calls in between stay quiet, so a stuck agent costs a few lines, not one per call.
 * A failed call is recorded (its error is its result) but never noted here: the failure counter
 * of `loop-guard.ts` owns that.
 */
export function observeRepeat(state: RepeatState, call: CallFacts): RepeatFinding | undefined {
  const key = `${call.sig}|${call.result}`
  state.streak =
    state.streak?.key === key ? { key, count: state.streak.count + 1 } : { key, count: 1 }
  state.history.push(`${key}|${call.poller ? 1 : 0}`)
  if (state.history.length > CYCLE_HISTORY) {
    state.history.splice(0, state.history.length - CYCLE_HISTORY)
  }
  if (call.failed || call.replay === undefined) {
    state.replay = undefined
  } else {
    const replayKey = `${call.sig}|${call.replay}`
    state.replay =
      state.replay?.key === replayKey
        ? { key: replayKey, count: state.replay.count + 1 }
        : { key: replayKey, count: 1 }
  }
  if (call.failed) {
    return undefined
  }
  const streak = call.poller ? undefined : reached(state.streak.count)
  if (streak) {
    return { kind: 'streak', count: state.streak.count, period: 1, ...streak }
  }
  const cycle = detectCycle(state.history)
  if (!cycle) {
    delete state.cycleNoted
  }
  // The same lap count holds for `period` calls in a row (any alignment of a cycle repeats), so a
  // count is noted once.
  const lap = cycle && cycle.laps > (state.cycleNoted ?? 0) ? reached(cycle.laps) : undefined
  if (cycle && lap) {
    state.cycleNoted = cycle.laps
    return { kind: 'cycle', count: cycle.laps, period: cycle.period, ...lap }
  }
  const replay = state.replay ? reached(state.replay.count) : undefined
  if (state.replay && replay) {
    return { kind: 'success', count: state.replay.count, period: 1, ...replay }
  }
  return undefined
}
