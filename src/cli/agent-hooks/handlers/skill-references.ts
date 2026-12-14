import { splitAsterContext } from '../../../shared/aster-context-block'
import {
  readRecord,
  readString,
  type AgentHookContext,
  type AgentHookHandler,
  type HookInput,
  type RoutingEntry,
  type ScopeState
} from '../hook-types'
import {
  agentOf,
  deliver,
  logDecisions,
  MAX_POINTERS_AFTER_RESUME,
  MAX_POINTERS_PER_EVENT,
  pointerLine
} from '../skill-routing/reference-delivery'
import {
  commandKinds,
  routeAction,
  routeKey,
  routePrompt,
  type RouteCandidate,
  type ToolAction
} from '../skill-routing/reference-router'
import { texSectionKinds } from '../skill-routing/tex-sections'
import {
  absolutePath,
  bashReadTarget,
  toolFilePath,
  toolInput,
  toolName,
  WRITE_TOOLS
} from '../tool-targets'

export {
  AGENT_HOOK_AGENT_ENV,
  MAX_HOOK_TEXT_CHARS,
  MAX_REFERENCE_BODY_CHARS,
  MAX_TURN_BODIES,
  MAX_TURN_CHARS,
  ROUTING_LOG_FILE,
  skillsRoot
} from '../skill-routing/reference-delivery'

const CODEX_SHELL_TOOLS = new Set(['shell', 'local_shell', 'exec_command', 'container.exec'])
// Why: the skills tell agents to run `node "$(aster research harness-path)" run exec ...`, and the
// routing patterns name the harness as `cli.mjs`, so the substitution reads as that file.
const HARNESS_PATH_SUBSTITUTION = /"?\$\(\s*aster(?:-dev)?\s+research\s+harness-path\s*\)"?/g
const READ_FILE_TOOLS = new Set(['Read', 'NotebookRead'])

/** What a tool call touched, for Claude's tools and Codex's shell and patch tools. */
export function toolAction(input: HookInput): ToolAction | null {
  const name = toolName(input)
  const cwd = readString(input.cwd)
  const args = toolInput(input)
  if (name === 'Bash' || CODEX_SHELL_TOOLS.has(name)) {
    const raw = args.command ?? args.cmd
    const written = Array.isArray(raw)
      ? raw.filter((part) => typeof part === 'string').join(' ')
      : readString(raw)
    if (!written) {
      return null
    }
    const command = written.replace(HARNESS_PATH_SUBSTITUTION, 'cli.mjs')
    // Why: Codex wraps commands as `bash -lc "<script>"`.
    const script = /^(?:ba|z)?sh -l?c\s+(.+)$/s.exec(command)?.[1]?.replace(/^(['"])(.*)\1$/s, '$2')
    const read = bashReadTarget(script ?? command, cwd)
    return { command, paths: read ? [read.path] : [], kinds: commandKinds(command), cwd }
  }
  if (READ_FILE_TOOLS.has(name) || WRITE_TOOLS.has(name)) {
    const path = toolFilePath(input)
    return path ? { paths: [path], kinds: [], cwd } : null
  }
  if (name === 'apply_patch') {
    const patch = readString(args.input) ?? readString(args.patch) ?? readString(args.command) ?? ''
    const paths = [...patch.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)].map((match) =>
      absolutePath(match[1].trim(), cwd)
    )
    return paths.length ? { paths, kinds: [], cwd } : null
  }
  return null
}

const MAX_TEX_BYTES = 2 * 1024 * 1024

/** An edit inside a .tex file also names the section it landed in, as a kind. */
function withTexSection(ctx: AgentHookContext, input: HookInput, action: ToolAction): ToolAction {
  const name = toolName(input)
  const path = action.paths[0]
  if ((name !== 'Edit' && name !== 'MultiEdit') || !path?.endsWith('.tex')) {
    return action
  }
  const args = toolInput(input)
  const edits = Array.isArray(args.edits)
    ? args.edits.map((edit) => readString(readRecord(edit)?.new_string) ?? '')
    : [readString(args.new_string) ?? '']
  const text = ctx.services.readText(path, MAX_TEX_BYTES)
  const kinds = text === null ? [] : texSectionKinds(text, edits)
  return kinds.length ? { ...action, kinds: [...action.kinds, ...kinds] } : action
}

/** The person's words, and the `aster-context` blocks kept apart so they can only re-rank. */
export function promptParts(prompt: string): { request: string; contexts: string[] } {
  const split = splitAsterContext(prompt)
  return split
    ? {
        request: split.request,
        contexts: split.contexts.map((block) => `${block.label}\n${block.body}`)
      }
    : { request: prompt, contexts: [] }
}

function bumpEpoch(ctx: AgentHookContext): number {
  ctx.session.epoch = (ctx.session.epoch ?? 0) + 1
  return ctx.session.epoch
}

/** References the main scope held in `epoch`, most recent first. */
function heldIn(scope: ScopeState, epoch: number): [string, ScopeState['references'][string]][] {
  // Why the index: two deliveries in one millisecond keep the later one first.
  return Object.entries(scope.references)
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry: [, held] }) => held.epoch === epoch)
    .sort((left, right) => right.entry[1].at - left.entry[1].at || right.index - left.index)
    .map(({ entry }) => entry)
}

function entryFor(routing: readonly RoutingEntry[], key: string): RoutingEntry | undefined {
  return routing.find((entry) => routeKey(entry) === key)
}

/** After compaction: the latest body again, and pointers to the rest that were in use. */
function reinjectAfterCompact(ctx: AgentHookContext, previous: number): string | undefined {
  const routing = ctx.services.routing()
  const held = heldIn(ctx.scope, previous)
    .map(([key, delivery]) => ({ key, delivery, entry: entryFor(routing, key) }))
    .filter((item): item is typeof item & { entry: RoutingEntry } => item.entry !== undefined)
  if (held.length === 0) {
    return undefined
  }
  const latestBody = held.find((item) => item.delivery.mode === 'body')
  const candidates: RouteCandidate[] = held.map((item) => ({
    entry: item.entry,
    key: item.key,
    stage: 'keyword',
    confidence: item === latestBody ? 'high' : 'medium',
    reason: 'compact',
    score: 0,
    margin: 0
  }))
  ctx.scope.turn = { at: ctx.now(), bodies: 0, chars: 0 }
  const ordered = latestBody
    ? [
        candidates[held.indexOf(latestBody)],
        ...candidates.filter((_, at) => at !== held.indexOf(latestBody))
      ]
    : candidates
  const { text, decisions } = deliver(ctx, ordered.slice(0, 1 + MAX_POINTERS_PER_EVENT))
  logDecisions(ctx, 'SessionStart', decisions)
  return text
}

function pointersAfterResume(ctx: AgentHookContext): string | undefined {
  const routing = ctx.services.routing()
  const lines = heldIn(ctx.scope, ctx.session.epoch ?? 0)
    .map(([key]) => entryFor(routing, key))
    .filter((entry): entry is RoutingEntry => entry !== undefined)
    .slice(0, MAX_POINTERS_AFTER_RESUME)
    .map((entry) => pointerLine(ctx, entry))
  return lines.length
    ? `Aster skill references this conversation was using:\n${lines.join('\n')}`
    : undefined
}

/**
 * Delivers the skill reference that fits the moment (spec section 5): on the person's message
 * (trigger phrases, then BM25 over the routing table; small talk and short questions stand down),
 * after a tool call (the file read or edited, the command run, its --kind or --section), and again
 * after compaction. High confidence sends the reference's text; medium sends a one-line pointer.
 * Every decision is logged without prompt text.
 */
export const skillReferencesHandler: AgentHookHandler = {
  id: 'skill-references',
  family: 'hints',
  events: ['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'PostToolUseFailure'],
  run(input, ctx) {
    if (ctx.event === 'SessionStart') {
      const source = readString(input.source)
      if (source === 'compact') {
        const previous = ctx.session.epoch ?? 0
        bumpEpoch(ctx)
        const text = reinjectAfterCompact(ctx, previous)
        return text ? { additionalContext: text } : undefined
      }
      if (source === 'clear') {
        bumpEpoch(ctx)
        return undefined
      }
      if (source === 'resume') {
        const text = pointersAfterResume(ctx)
        return text ? { additionalContext: text } : undefined
      }
      return undefined
    }
    const routing = ctx.services.routing()
    if (routing.length === 0) {
      return undefined
    }
    if (ctx.event === 'UserPromptSubmit') {
      // Why: Codex forgets skills between turns, so its references may come back every turn.
      if (agentOf(ctx) === 'codex') {
        bumpEpoch(ctx)
      }
      ctx.scope.turn = { at: ctx.now(), bodies: 0, chars: 0 }
      const { request, contexts } = promptParts(readString(input.prompt) ?? '')
      const routed = routePrompt(routing, request, contexts)
      if (routed.standDown) {
        logDecisions(ctx, ctx.event, [], routed.standDown)
        return undefined
      }
      const { text, decisions } = deliver(ctx, routed.candidates)
      logDecisions(ctx, ctx.event, decisions)
      return text ? { additionalContext: text } : undefined
    }
    if (ctx.event === 'PostToolUse' || ctx.event === 'PostToolUseFailure') {
      // Why failures too: a failed run command or log read is exactly when triage helps.
      if (readRecord(input.tool_input) === undefined) {
        return undefined
      }
      const action = toolAction(input)
      if (!action) {
        return undefined
      }
      const candidates = routeAction(routing, withTexSection(ctx, input, action))
      if (candidates.length === 0) {
        return undefined
      }
      const { text, decisions } = deliver(ctx, candidates)
      logDecisions(ctx, ctx.event, decisions)
      return text ? { additionalContext: text } : undefined
    }
    return undefined
  }
}
