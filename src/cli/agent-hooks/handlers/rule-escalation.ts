import type {
  AgentHookContext,
  AgentRule,
  DenialRecord,
  HandlerResult,
  HookInput
} from '../hook-types'
import { toolName } from '../tool-targets'
import { callSignature, describeCall } from './call-signature'
import { denySteerMessage } from './guardrail-text'

/** The third denial of the same call by the same rule: the deny text stops, the person is told. */
export const DENY_ESCALATION_AT = 3
const DENIAL_WINDOW_MS = 30 * 60 * 1000
const MAX_DENIALS = 64

function prune(denials: Record<string, DenialRecord>): void {
  const keys = Object.keys(denials)
  keys
    .sort((a, b) => denials[a].lastAt - denials[b].lastAt)
    .slice(0, Math.max(0, keys.length - MAX_DENIALS))
    .forEach((key) => delete denials[key])
}

/**
 * The answer to a call that deny rules refused. The first two refusals carry each rule's message
 * and fix. From the third refusal of the same call by the same rule in this session the fix is not
 * repeated (the agent has read it twice): it gets one short steer to stop and ask the person, and
 * the person gets one notice through `/agent-hook/notice`. Later refusals repeat only the steer.
 */
export async function denyResult(
  denied: readonly AgentRule[],
  input: HookInput,
  ctx: AgentHookContext,
  describeRule: (rule: AgentRule) => string
): Promise<HandlerResult> {
  const denials = (ctx.session.denials ??= {})
  const signature = callSignature(input)
  const now = ctx.now()
  const plain: string[] = []
  const escalated: { rule: AgentRule; record: DenialRecord }[] = []
  for (const rule of denied) {
    const key = `${rule.id}|${signature}`
    const previous = denials[key]
    const record: DenialRecord =
      previous && now - previous.lastAt < DENIAL_WINDOW_MS
        ? { ...previous, count: previous.count + 1, lastAt: now }
        : { count: 1, lastAt: now }
    denials[key] = record
    if (record.count >= DENY_ESCALATION_AT) {
      escalated.push({ rule, record })
    } else {
      plain.push(`Aster rule ${rule.id}: ${describeRule(rule)}`)
    }
  }
  prune(denials)
  const fresh = escalated.filter(({ record }) => !record.notified)
  if (fresh.length > 0) {
    fresh.forEach(({ record }) => (record.notified = true))
    await ctx.services.notify({
      kind: 'rule-escalation',
      title: 'An agent keeps hitting a blocked step',
      body: `${fresh.map(({ rule }) => `Rule ${rule.id}`).join(', ')} refused ${describeCall(input)} ${fresh[0].record.count} times in this session. ${fresh[0].rule.message}`
    })
  }
  const steers = escalated.map(({ rule, record }) =>
    denySteerMessage(rule.id, toolName(input), record.count)
  )
  return {
    permissionDecision: 'deny',
    permissionDecisionReason: [...plain, ...steers].join('\n')
  }
}
