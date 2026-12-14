// Turns routed skill references into hook text for one event: bodies and pointers within the
// spec's budgets (section 1), dedupe by compaction epoch, and the decision log.
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { AgentHookContext, RoutingEntry, ScopeState } from '../hook-types'
import type { RouteCandidate } from './reference-router'

// Budgets from docs/ASTER-SKILL-AUTHORING-SPEC.md section 1 (characters, not tokens).
export const MAX_REFERENCE_BODY_CHARS = 7000
export const MAX_HOOK_TEXT_CHARS = 9000
export const MAX_TURN_BODIES = 2
export const MAX_TURN_CHARS = 14_000
export const MAX_POINTERS_PER_EVENT = 2
export const MAX_POINTERS_AFTER_RESUME = 3
export const ROUTING_LOG_FILE = 'skill-routing.jsonl'

/** Set by Aster for agents whose hooks come through this runtime but read `~/.agents/skills`. */
export const AGENT_HOOK_AGENT_ENV = 'ASTER_AGENT_HOOK_AGENT'

export type HookAgent = 'claude' | 'codex'

export function agentOf(ctx: AgentHookContext): HookAgent {
  return ctx.env[AGENT_HOOK_AGENT_ENV] === 'codex' ? 'codex' : 'claude'
}

/** The installed skill folder this agent reads on this host. */
export function skillsRoot(env: AgentHookContext['env'], agent: HookAgent): string | null {
  const home = env.HOME
  if (agent === 'codex') {
    return home ? join(home, '.agents', 'skills') : null
  }
  const configDir = env.CLAUDE_CONFIG_DIR || (home ? join(home, '.claude') : null)
  return configDir ? join(configDir, 'skills') : null
}

function shortHash(text: string): string {
  return createHash('sha1').update(text).digest('hex').slice(0, 12)
}

/** Where the agent can read this entry itself: the installed file, else the CLI that prints it. */
function pointerTarget(ctx: AgentHookContext, entry: RoutingEntry): string {
  const root = skillsRoot(ctx.env, agentOf(ctx))
  const file = root
    ? entry.reference
      ? join(root, entry.skill, 'references', `${entry.reference}.md`)
      : join(root, entry.skill, 'SKILL.md')
    : null
  if (file && ctx.services.statFile(file)) {
    return file
  }
  return entry.reference
    ? `\`aster skills get ${entry.skill} --reference ${entry.reference}\``
    : `\`aster skills get ${entry.skill}\``
}

function label(entry: RoutingEntry): string {
  return entry.reference ? `${entry.skill}/${entry.reference}` : entry.skill
}

export function pointerLine(ctx: AgentHookContext, entry: RoutingEntry): string {
  const about = entry.summary ?? entry.hint
  const when = entry.when ? ` It is for: ${entry.when.replace(/\.$/, '')}.` : ''
  const kind = entry.reference
    ? 'Aster skill reference that may apply'
    : 'Aster skill that may apply'
  return `${kind}: ${label(entry)}. ${about.replace(/\.$/, '')}.${when} Text: ${pointerTarget(ctx, entry)}.`
}

const REASON_TEXT: Record<string, string> = {
  kind_arg: 'the command names this kind',
  path_glob: 'it covers the file just used',
  command_regex: 'it covers the command just run',
  keyword_phrase: 'it matches the request',
  keyword_phrases: 'it matches the request',
  compact: 'it was in use before the conversation was summarized'
}

function bodyText(ctx: AgentHookContext, candidate: RouteCandidate, body: string): string {
  const clipped =
    body.length <= MAX_REFERENCE_BODY_CHARS
      ? body.trimEnd()
      : `${body.slice(0, MAX_REFERENCE_BODY_CHARS).trimEnd()}\n[… the rest is in the file below]`
  const why = REASON_TEXT[candidate.reason.split('+')[0]] ?? 'it matches the current work'
  return `Aster skill reference ${label(candidate.entry)} (added by Aster because ${why}; file: ${pointerTarget(ctx, candidate.entry)}):\n\n${clipped}`
}

export type Decision = {
  candidate: RouteCandidate
  action: 'body' | 'pointer' | 'dedupe' | 'budget' | 'missing'
}

export function logDecisions(
  ctx: AgentHookContext,
  event: string,
  decisions: readonly Decision[],
  standDown?: string
): void {
  if (!ctx.sessionDir) {
    return
  }
  const file = join(ctx.sessionDir, ROUTING_LOG_FILE)
  const epoch = ctx.session.epoch ?? 0
  const at = new Date(ctx.now()).toISOString()
  if (standDown) {
    ctx.services.appendLine(
      file,
      JSON.stringify({
        at,
        event,
        stage: 'prompt',
        ref: null,
        reason_code: standDown,
        margin: 0,
        epoch
      })
    )
  }
  for (const { candidate, action } of decisions) {
    ctx.services.appendLine(
      file,
      JSON.stringify({
        at,
        event,
        stage: candidate.stage,
        ref: candidate.key,
        reason_code: candidate.reason,
        confidence: candidate.confidence,
        margin: candidate.margin,
        action,
        epoch
      })
    )
  }
}

function turnOf(scope: ScopeState, now: number): NonNullable<ScopeState['turn']> {
  scope.turn ??= { at: now, bodies: 0, chars: 0 }
  return scope.turn
}

/**
 * Turns ranked candidates into hook text: at most one body per hook string (two per turn), the
 * rest as one-line pointers, nothing the scope already holds in this compaction epoch.
 */
export function deliver(
  ctx: AgentHookContext,
  candidates: readonly RouteCandidate[]
): {
  text: string | undefined
  decisions: Decision[]
} {
  const epoch = ctx.session.epoch ?? 0
  const turn = turnOf(ctx.scope, ctx.now())
  const parts: string[] = []
  const decisions: Decision[] = []
  let chars = 0
  let pointers = 0
  let bodyThisEvent = false
  const bodiedSkills = new Set<string>()
  for (const candidate of candidates) {
    const held = ctx.scope.references[candidate.key]
    const inEpoch = held?.epoch === epoch
    const wantsBody = candidate.confidence === 'high' && candidate.entry.reference !== undefined
    if (inEpoch && (held.mode === 'body' || !wantsBody)) {
      decisions.push({ candidate, action: 'dedupe' })
      continue
    }
    if (wantsBody && !bodyThisEvent) {
      const body = ctx.services.referenceBody(
        candidate.entry.skill,
        candidate.entry.reference ?? ''
      )
      if (body === null) {
        decisions.push({ candidate, action: 'missing' })
      } else {
        const text = bodyText(ctx, candidate, body)
        const hash = shortHash(body)
        if (
          turn.bodies < MAX_TURN_BODIES &&
          turn.chars + text.length <= MAX_TURN_CHARS &&
          chars + text.length <= MAX_HOOK_TEXT_CHARS
        ) {
          parts.unshift(text)
          chars += text.length
          turn.bodies += 1
          turn.chars += text.length
          bodyThisEvent = true
          bodiedSkills.add(candidate.entry.skill)
          ctx.scope.references[candidate.key] = { hash, epoch, at: ctx.now(), mode: 'body' }
          decisions.push({ candidate, action: 'body' })
          continue
        }
      }
    }
    // Why: a skill pointer next to one of its own references repeats it.
    if (!candidate.entry.reference && bodiedSkills.has(candidate.entry.skill)) {
      decisions.push({ candidate, action: 'dedupe' })
      continue
    }
    const line = pointerLine(ctx, candidate.entry)
    if (
      pointers >= MAX_POINTERS_PER_EVENT ||
      chars + line.length + 1 > MAX_HOOK_TEXT_CHARS ||
      turn.chars + line.length > MAX_TURN_CHARS
    ) {
      decisions.push({ candidate, action: 'budget' })
      continue
    }
    parts.push(line)
    chars += line.length + 1
    turn.chars += line.length
    pointers += 1
    ctx.scope.references[candidate.key] = {
      hash: held?.hash ?? '',
      epoch,
      at: ctx.now(),
      mode: 'pointer'
    }
    decisions.push({ candidate, action: 'pointer' })
  }
  return { text: parts.length ? parts.join('\n\n') : undefined, decisions }
}
