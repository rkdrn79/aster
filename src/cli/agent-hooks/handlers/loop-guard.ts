import {
  readString,
  type AgentHookContext,
  type AgentHookHandler,
  type FailureRecord,
  type HandlerResult,
  type HookInput
} from '../hook-types'
import { toolName } from '../tool-targets'
import { callSignature, describeCall, fingerprint, resultText } from './call-signature'
import { repeatMessage } from './guardrail-text'
import { observeRepeat, replayFingerprint, tracksReplay } from './loop-repeat'
import { isPollerCall } from './status-poll'

/** The redirect goes out on this many identical failures, the notification on the next one. */
export const LOOP_REPEAT_LIMIT = 3
const LOOP_WINDOW_MS = 30 * 60 * 1000

function firstErrorLine(input: HookInput): string {
  const lines = (readString(input.error) ?? '').split('\n').map((line) => line.trim())
  const line = lines.find((entry) => entry && !/^exit code \d+$/i.test(entry)) ?? lines[0] ?? ''
  return line.length > 240 ? `${line.slice(0, 240)}…` : line
}

/** Records the call for the repeat detectors; says something only when a success repeats. */
async function observe(
  input: HookInput,
  ctx: AgentHookContext,
  failed: boolean
): Promise<HandlerResult | undefined> {
  const repeats = (ctx.scope.repeats ??= { history: [] })
  const finding = observeRepeat(repeats, {
    sig: callSignature(input),
    result: fingerprint(failed ? (readString(input.error) ?? '') : resultText(input)),
    poller: isPollerCall(input),
    failed,
    replay: !failed && tracksReplay(input) ? replayFingerprint(input) : undefined
  })
  if (!finding) {
    return undefined
  }
  if (finding.person) {
    await ctx.services.notify({
      kind: 'loop-repeat',
      title: 'An agent keeps repeating the same step',
      body: `${describeCall(input)} was repeated ${finding.count} times${finding.kind === 'cycle' ? ` in a cycle of ${finding.period} calls` : ''} with the same result.`
    })
  }
  return {
    additionalContext: repeatMessage(finding.kind, finding.steer, {
      tool: toolName(input),
      count: finding.count,
      period: finding.period
    })
  }
}

async function onFailure(
  input: HookInput,
  ctx: AgentHookContext
): Promise<HandlerResult | undefined> {
  if (input.is_interrupt === true) {
    return undefined
  }
  await observe(input, ctx, true)
  const signature = callSignature(input)
  const now = ctx.now()
  const previous = ctx.scope.failures[signature]
  const record: FailureRecord =
    previous && now - previous.lastAt < LOOP_WINDOW_MS
      ? { ...previous, count: previous.count + 1, lastAt: now }
      : { count: 1, lastAt: now }
  ctx.scope.failures[signature] = record
  if (record.count >= LOOP_REPEAT_LIMIT && !record.redirected) {
    record.redirected = true
    return {
      additionalContext: `Aster loop guard: ${describeCall(input)} has now failed ${record.count} times in this session with the same input (last error: ${firstErrorLine(input) || 'see above'}). Do not run it again unchanged. Read the error, change the command or the approach, or ask the user if you are blocked.`
    }
  }
  if (record.count > LOOP_REPEAT_LIMIT && !record.notified) {
    record.notified = true
    await ctx.services.notify({
      kind: 'loop-guard',
      title: 'An agent keeps repeating a failing step',
      body: `${describeCall(input)} failed ${record.count} times in a row. Last error: ${firstErrorLine(input) || 'none shown'}`
    })
    return {
      additionalContext:
        'Aster loop guard: the same call failed again after the redirect, so Aster has told the user. Stop retrying it; explain what blocks you.'
    }
  }
  return undefined
}

/**
 * Same failing call again and again: one redirect in context, then a notification to the person.
 * Successful repeats too (Hermes thresholds, see loop-repeat.ts): the same call returning the same
 * result, a cycle of two to four calls, and a side-effecting call succeeding again; a UserPromptSubmit
 * starts the person's next turn with a clean history.
 */
export const loopGuardHandler: AgentHookHandler = {
  id: 'loop-guard',
  family: 'loop',
  events: ['PostToolUseFailure', 'PostToolUse', 'UserPromptSubmit'],
  run(input, ctx) {
    if (ctx.event === 'UserPromptSubmit') {
      for (const scope of Object.values(ctx.session.scopes)) {
        delete scope.repeats
      }
      return undefined
    }
    if (ctx.event === 'PostToolUse') {
      // A success ends the failure streak for that exact call.
      if (Object.keys(ctx.scope.failures).length) {
        delete ctx.scope.failures[callSignature(input)]
      }
      return observe(input, ctx, false)
    }
    return onFailure(input, ctx)
  }
}
