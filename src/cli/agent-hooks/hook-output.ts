import { ASTER_AGENT_HOOKS_ENV } from '../../shared/claude-token-saving'
import {
  AGENT_HOOK_FAMILIES,
  type AgentHookEvent,
  type AgentHookFamily,
  type HandlerResult
} from './hook-types'

/** Claude caps nothing here, so Aster does: a hook's context costs tokens on every later call. */
export const MAX_ADDITIONAL_CONTEXT_CHARS = 9500
/** Claude appends PreCompact stdout to the summary prompt; keep it a short instruction. */
export const MAX_COMPACT_INSTRUCTIONS_CHARS = 10_000
/** A Stop reason becomes the next prompt Claude works from; it is a short instruction, not a log. */
export const MAX_STOP_REASON_CHARS = 2000

/**
 * `ASTER_AGENT_HOOKS` lists the families that are on, comma separated. Unset means all on (a
 * session Aster launched before the setting existed); an empty value means all off.
 */
export function enabledFamilies(
  env: Readonly<Record<string, string | undefined>>
): Set<AgentHookFamily> {
  const value = env[ASTER_AGENT_HOOKS_ENV]
  if (value === undefined) {
    return new Set(AGENT_HOOK_FAMILIES)
  }
  const named = new Set(value.split(',').map((entry) => entry.trim()))
  return new Set(AGENT_HOOK_FAMILIES.filter((family) => named.has(family)))
}

/** What a hook prints when it has nothing to say; PreCompact stdout would become instructions. */
export function neutralOutput(event: string | undefined): string {
  return event === 'PreCompact' ? '' : '{}\n'
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 40)}\n[… shortened by Aster]`
}

const DECISION_RANK = { deny: 2, ask: 1 } as const

/** Later handlers add context; the strictest decision and the first output rewrite win. */
export function mergeResults(into: HandlerResult, next: HandlerResult): HandlerResult {
  const merged: HandlerResult = { ...into }
  if (next.additionalContext) {
    merged.additionalContext = merged.additionalContext
      ? `${merged.additionalContext}\n\n${next.additionalContext}`
      : next.additionalContext
  }
  if (
    next.permissionDecision &&
    (!merged.permissionDecision ||
      DECISION_RANK[next.permissionDecision] > DECISION_RANK[merged.permissionDecision])
  ) {
    merged.permissionDecision = next.permissionDecision
    merged.permissionDecisionReason = next.permissionDecisionReason
  }
  if (next.updatedToolOutput !== undefined && merged.updatedToolOutput === undefined) {
    merged.updatedToolOutput = next.updatedToolOutput
  }
  if (next.compactInstructions) {
    merged.compactInstructions = merged.compactInstructions
      ? `${merged.compactInstructions}\n\n${next.compactInstructions}`
      : next.compactInstructions
  }
  if (next.blockStop) {
    merged.blockStop = merged.blockStop ? `${merged.blockStop}\n${next.blockStop}` : next.blockStop
  }
  return merged
}

/** The stdout Claude reads for this event, per its hook output schema (2.1.309). */
export function renderOutput(event: AgentHookEvent, result: HandlerResult): string {
  if (event === 'PreCompact') {
    return result.compactInstructions
      ? `${clip(result.compactInstructions, MAX_COMPACT_INSTRUCTIONS_CHARS)}\n`
      : ''
  }
  if (event === 'Stop') {
    // Stop has no hookSpecificOutput: a top-level decision keeps Claude working, with this reason.
    return result.blockStop
      ? `${JSON.stringify({ decision: 'block', reason: clip(result.blockStop, MAX_STOP_REASON_CHARS) })}\n`
      : '{}\n'
  }
  const additionalContext = result.additionalContext
    ? clip(result.additionalContext, MAX_ADDITIONAL_CONTEXT_CHARS)
    : undefined
  const specific: Record<string, unknown> = {}
  if (additionalContext) {
    specific.additionalContext = additionalContext
  }
  if (event === 'PreToolUse' && result.permissionDecision) {
    specific.permissionDecision = result.permissionDecision
    specific.permissionDecisionReason = result.permissionDecisionReason ?? 'Blocked by Aster'
  }
  if (event === 'PostToolUse' && result.updatedToolOutput !== undefined) {
    specific.updatedToolOutput = result.updatedToolOutput
  }
  if (Object.keys(specific).length === 0) {
    return '{}\n'
  }
  return `${JSON.stringify({ hookSpecificOutput: { hookEventName: event, ...specific } })}\n`
}
