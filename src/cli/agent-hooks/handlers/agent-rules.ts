import { join } from 'node:path'
import { compilePattern, matchesGlob } from '../hook-data'
import { GRAPH_NODE_SCOPE_CHECK, graphScopeViolation } from '../graph-scope'
import {
  readString,
  type AgentHookContext,
  type AgentHookHandler,
  type AgentRule,
  type HandlerResult,
  type HookInput
} from '../hook-types'
import {
  bashCommand,
  READ_TOOLS,
  toolFilePath,
  toolName,
  WRITE_TOOLS,
  writtenContent
} from '../tool-targets'
import { denyResult } from './rule-escalation'
import { unregisteredRunCheck, type CheckHit } from './run-tracking'

const MAX_WARNINGS = 3

function appliesTo(rule: AgentRule, name: string): boolean {
  switch (rule.when) {
    case 'run':
      return name === 'Bash'
    case 'read':
      return READ_TOOLS.has(name)
    case 'write':
      return WRITE_TOOLS.has(name)
    case 'tool':
      return true
  }
}

/**
 * Named checks (`check` in agent-rules.json) this runtime can run, each on the event it belongs
 * to. `unregistered-run` is the Stop rule's: it needs the launches and Runs the session recorded
 * (run-tracker.ts), which no pattern can see.
 */
const CHECKS: Readonly<Record<string, (ctx: AgentHookContext) => CheckHit | null>> = {
  'unregistered-run': unregisteredRunCheck
}

/**
 * A named check's answer for one call (PreToolUse). `graph-node-scope` reads the worker's graph
 * scope file; a rule with a check matches only when the check says true.
 */
export type RuleChecks = Readonly<Record<string, (input: HookInput) => boolean>>

/**
 * Whether the rule matches this call. A rule with a `check` matches only when the caller supplied
 * that check and it says true; a Stop-only check (`CHECKS`) is never supplied here, so it never
 * matches a tool call (only a Stop event runs it, see `onStop`).
 */
export function ruleMatches(rule: AgentRule, input: HookInput, checks: RuleChecks = {}): boolean {
  if (!rule.check) {
    return patternsMatch(rule, input)
  }
  const call = checks[rule.check]
  return call !== undefined && patternsMatch(rule, input) && call(input) === true
}

/** Every field the rule names must match; a rule naming none matches nothing. */
function patternsMatch(rule: AgentRule, input: HookInput): boolean {
  const name = toolName(input)
  if (!appliesTo(rule, name)) {
    return false
  }
  const { command, path, tool, content } = rule.match
  if (!command && !path && !tool && !content) {
    return false
  }
  if (tool && !compilePattern(`^(?:${tool})$`)?.test(name)) {
    return false
  }
  if (command) {
    const text = bashCommand(input)
    if (text === undefined || !compilePattern(command)?.test(text)) {
      return false
    }
  }
  if (path) {
    const target = toolFilePath(input)
    if (!target || !matchesGlob(path, target, readString(input.cwd))) {
      return false
    }
  }
  if (content && !compilePattern(content)?.test(writtenContent(input))) {
    return false
  }
  return true
}

const MAX_FIX_COMMAND_CHARS = 400

/** `{command}` and `{path}` in a fix become what the agent just ran or wrote to. */
export function fillFixPlaceholders(fix: string, input: HookInput): string {
  const command = bashCommand(input)
  const path = toolFilePath(input)
  // Why replacer functions: a command may hold `$&` or `$1`, which a string replacement would expand.
  return fix
    .replaceAll('{command}', () =>
      command === undefined
        ? '{command}'
        : command.length > MAX_FIX_COMMAND_CHARS
          ? `${command.slice(0, MAX_FIX_COMMAND_CHARS)}…`
          : command
    )
    .replaceAll('{path}', () => path ?? '{path}')
}

function describe(rule: AgentRule, input: HookInput, detail?: string): string {
  return [
    rule.message,
    detail ?? '',
    rule.fix ? `Fix: ${fillFixPlaceholders(rule.fix, input)}` : ''
  ]
    .filter(Boolean)
    .join(' ')
}

function logShadow(ctx: AgentHookContext, rule: AgentRule, tool: string, target: string): void {
  if (ctx.stateRoot) {
    ctx.services.appendLine(
      join(ctx.stateRoot, 'rules-shadow.jsonl'),
      JSON.stringify({
        at: new Date(ctx.now()).toISOString(),
        rule: rule.id,
        session: ctx.sessionId,
        tool,
        target: target.slice(0, 300)
      })
    )
  }
}

/**
 * A Stop rule with no named check: its patterns (the tool `Stop` and a `content` regex over the
 * agent's last reply) are the whole test. The detail names the words that matched.
 */
function patternHit(rule: AgentRule, stop: HookInput): CheckHit {
  const found = rule.match.content
    ? compilePattern(rule.match.content)?.exec(writtenContent(stop))?.[0]
    : undefined
  return { detail: found ? `Your reply says "${found}".` : '', commit: () => {} }
}

/**
 * Stop: the rules that name a check, and the rules whose patterns match the Stop event itself
 * (`when: tool`, `match.tool: Stop`, optionally `content` over the last reply). A warn or deny
 * rule keeps the agent working once (Claude runs no Stop hook while it is already continuing for
 * one; the dispatcher honours that and the check reports each set of launches once), a shadow
 * rule only logs.
 */
function onStop(input: HookInput, ctx: AgentHookContext): HandlerResult | undefined {
  if (input.stop_hook_active === true) {
    return undefined
  }
  const stop: HookInput = {
    tool_name: 'Stop',
    last_assistant_message: input.last_assistant_message
  }
  const reasons: string[] = []
  for (const rule of ctx.services.rules()) {
    const check = rule.check ? CHECKS[rule.check] : undefined
    // A check this event cannot run (graph-node-scope reads tool calls) leaves the rule out.
    if ((rule.check && !check) || !patternsMatch(rule, stop)) {
      continue
    }
    const hit = check ? check(ctx) : patternHit(rule, stop)
    if (!hit) {
      continue
    }
    if (rule.level === 'shadow') {
      logShadow(ctx, rule, 'Stop', hit.detail)
    } else {
      hit.commit()
      reasons.push(`Aster rule ${rule.id}: ${describe(rule, stop, hit.detail)}`)
    }
  }
  return reasons.length > 0 ? { blockStop: reasons.join('\n') } : undefined
}

/**
 * agent-rules.json (P1-H) on PreToolUse: deny blocks the call with the fix as its reason (and, when
 * the same rule keeps refusing the same call, stops repeating it; see rule-escalation.ts), warn
 * adds the fix to context and lets the call run, shadow only logs (rules-shadow.jsonl) for rollout.
 * On Stop it runs the rules that name a check.
 */
export const agentRulesHandler: AgentHookHandler = {
  id: 'agent-rules',
  family: 'rules',
  events: ['PreToolUse', 'Stop'],
  run(input, ctx) {
    if (ctx.event === 'Stop') {
      return onStop(input, ctx)
    }
    const rules = ctx.services.rules()
    if (rules.length === 0) {
      return undefined
    }
    const denied: AgentRule[] = []
    const warned: AgentRule[] = []
    let outsideScope: string | null = null
    const checks: RuleChecks = {
      [GRAPH_NODE_SCOPE_CHECK]: (call) => (outsideScope = graphScopeViolation(call, ctx)) !== null
    }
    for (const rule of rules) {
      if (!ruleMatches(rule, input, checks)) {
        continue
      }
      if (rule.level === 'deny') {
        denied.push(rule)
      } else if (rule.level === 'warn') {
        warned.push(rule)
      } else {
        logShadow(ctx, rule, toolName(input), bashCommand(input) ?? toolFilePath(input) ?? '')
      }
    }
    if (denied.length) {
      return denyResult(
        denied,
        input,
        ctx,
        (rule) =>
          `${describe(rule, input)}${rule.check === GRAPH_NODE_SCOPE_CHECK && outsideScope ? ` (blocked path: ${outsideScope})` : ''}`
      )
    }
    if (warned.length) {
      return {
        additionalContext: warned
          .slice(0, MAX_WARNINGS)
          .map((rule) => `Aster rule ${rule.id} (warning): ${describe(rule, input)}`)
          .join('\n')
      }
    }
    return undefined
  }
}
