// Thresholds and wording after Hermes Agent `agent/tool_guardrails.py` (MIT, copyright (c) 2025
// Nous Research; notice in THIRD_PARTY_NOTICES.md): `STALL_GUARD_IDENTICAL_CALL_THRESHOLD` (3),
// `no_progress_block_after` (5), `_STALL_GUARD_MAX_CYCLE_PERIOD` (4), `_STALL_GUARD_CYCLE_HISTORY`
// (64), `_STEER_CHANGE_COURSE`, and the `_DECISION_MESSAGES` / `_IDENTICAL_*_NOTICE` templates.
// The templates are reworded for a hook that speaks after a call ran, never before it.

/** The Nth consecutive identical call (or lap of a cycle) that adds a notice. */
export const NOTICE_AT = 3
/** The Nth one that becomes a steer: change course or answer. */
export const STEER_AT = 5
/** Past the steer, the person hears about it once, at this count. */
export const PERSON_NOTICE_AT = 8
/** Longest repeating cycle of calls detected (A-B-A-B is period 2). */
export const CYCLE_MAX_PERIOD = 4
/** Calls remembered per context scope: five laps of the longest cycle, plus slack. */
export const CYCLE_HISTORY = 64

const CHANGE_COURSE =
  'Repeating it will not change the outcome. Change your approach (different arguments or a different tool) or answer the user with what you already have.'

export function ordinal(count: number): string {
  const teen = count % 100 >= 11 && count % 100 <= 13
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[count % 10] ?? 'th')
  return `${count}${suffix}`
}

export type RepeatKind = 'streak' | 'cycle' | 'success'

type RepeatFacts = { tool: string; count: number; period: number }

/** The context note for a repeat at its notice or steer count. */
export function repeatMessage(kind: RepeatKind, steer: boolean, facts: RepeatFacts): string {
  const { tool, count, period } = facts
  const nth = ordinal(count)
  if (kind === 'streak') {
    return steer
      ? `Aster loop guard: this is the ${nth} consecutive identical call to ${tool}: you have now made it ${count} times in a row with identical arguments and it returned the same result each time. ${CHANGE_COURSE}`
      : `Aster loop guard: this is the ${nth} consecutive identical call to ${tool} with identical arguments returning the same result. Do not repeat it: change arguments, use a different tool, or proceed with what you have.`
  }
  if (kind === 'cycle') {
    return steer
      ? `Aster loop guard: you have now repeated the same cycle of ${period} tool calls (ending with ${tool}) ${count} times with identical arguments and identical results. ${CHANGE_COURSE}`
      : `Aster loop guard: the last ${count} rounds repeated the same cycle of ${period} tool calls (ending with ${tool}) with identical arguments and identical results. Do not repeat the batch: change arguments, use a different tool, or proceed with what you have.`
  }
  return steer
    ? `Aster loop guard: this is attempt ${count} of the exact same ${tool} call with identical arguments; it already succeeded, so the action is done and running it again would only duplicate its effect. Take the next step or answer the user.`
    : `Aster loop guard: this is the ${nth} consecutive call to ${tool} with identical arguments, and each one succeeded. The action is already done: repeating it unchanged only duplicates its effect. Move on to the next step or report back.`
}

/** A rule keeps refusing the same call: the reason the agent reads instead of the rule's fix. */
export function denySteerMessage(rule: string, tool: string, count: number): string {
  return `Not run: this is attempt ${count} of the exact same ${tool} call with identical arguments, and Aster rule ${rule} refused it every time. Repeating it will not change the outcome. Stop retrying it: tell the person which rule blocks this step and why, and ask how to proceed. Aster has already told them.`
}
