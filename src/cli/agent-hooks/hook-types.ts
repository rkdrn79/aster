// Shapes shared by the agent hook dispatcher and its handlers. This folder is bundled into one
// self-contained file that runs on every host Aster installs Claude hooks on, so it imports only
// Node built-ins, siblings and dependency-free shared constants; see
// config/scripts/generate-agent-hook-bundle.mjs.
import {
  AGENT_HOOK_EVENTS,
  type AgentHookEvent,
  type AgentHookFamily
} from '../../shared/agent-hook-runtime-events'

export {
  AGENT_HOOK_EVENT_FAMILIES,
  AGENT_HOOK_EVENTS,
  AGENT_HOOK_FAMILIES,
  type AgentHookEvent,
  type AgentHookFamily
} from '../../shared/agent-hook-runtime-events'

export type HookInput = {
  readonly hook_event_name?: unknown
  readonly session_id?: unknown
  readonly transcript_path?: unknown
  readonly cwd?: unknown
  readonly agent_id?: unknown
  readonly source?: unknown
  readonly trigger?: unknown
  readonly prompt?: unknown
  readonly tool_name?: unknown
  readonly tool_input?: unknown
  readonly tool_response?: unknown
  readonly tool_use_id?: unknown
  readonly error?: unknown
  readonly is_interrupt?: unknown
  readonly stop_hook_active?: unknown
  readonly [key: string]: unknown
}

export type HandlerResult = {
  additionalContext?: string
  /** Never `allow`: a hook's allow would skip the user's own permission rules. */
  permissionDecision?: 'deny' | 'ask'
  permissionDecisionReason?: string
  /** Must keep the tool's own output shape, or Claude drops the rewrite. */
  updatedToolOutput?: unknown
  /** PreCompact only: plain text Claude appends to the summary instructions. */
  compactInstructions?: string
  /** Stop only: Claude keeps working and is shown this reason; never set while Stop is already continuing. */
  blockStop?: string
}

export type ReadRecord = { mtimeMs: number; size: number; at: number; via: 'Read' | 'Bash' }

/** What a scope was given of one reference in one compaction epoch. */
export type ReferenceDelivery = {
  hash: string
  epoch: number
  at: number
  mode: 'body' | 'pointer'
}

/** Bodies and characters delivered since the person's last message, for the per-turn budget. */
export type TurnBudget = { at: number; bodies: number; chars: number }

export type FailureRecord = {
  count: number
  lastAt: number
  redirected?: boolean
  notified?: boolean
}

/** One finished call in a scope's recent history, the loop guard's repeat detectors read these. */
export type RepeatState = {
  /** Newest last: `<call signature>|<result fingerprint>|<1 for a poller, else 0>`. */
  history: string[]
  /** Consecutive identical calls with identical results (`<signature>|<result>`). */
  streak?: { key: string; count: number }
  /** Consecutive identical successful calls whose results differ only in identifiers. */
  replay?: { key: string; count: number }
  /** The highest lap count of the current cycle already noted to the agent. */
  cycleNoted?: number
}

/** Per context scope: the main agent, or one subagent, whose context holds what it read. */
export type ScopeState = {
  reads: Record<string, ReadRecord>
  /** tool_use_id → the unchanged read PreToolUse found, for PostToolUse to answer. */
  pendingRereads: Record<string, { path: string; readAt: number }>
  /** path → when the agent was told "unchanged"; its next identical read goes through. */
  rereadNotices: Record<string, number>
  failures: Record<string, FailureRecord>
  /** `skill#reference` → what was delivered; an entry from an older epoch is gone from context. */
  references: Record<string, ReferenceDelivery>
  turn?: TurnBudget
  repeats?: RepeatState
}

/** How often one rule denied one normalised call in this session. */
export type DenialRecord = { count: number; lastAt: number; notified?: boolean }

/** A training or evaluation start the session ran outside `run exec`. */
export type LaunchRecord = { at: string; command: string }

/** Unchanged-status polls of one job, Run or log, for the auto-watch nudge. */
export type WatchRecord = { hash: string; count: number; at: number }

export type SessionState = {
  v: 1
  /** Bumped on SessionStart compact or clear: hook text from before it left the context. */
  epoch?: number
  lastPrompt?: { text: string; at: number }
  /** Memory records already in this session's context, so none is sent twice (workstream O5). */
  memoryShown?: string[]
  scopes: Record<string, ScopeState>
  updatedAt: number
  /** `<rule id>|<call signature>` → denials; session-wide, a subagent hitting the same wall counts. */
  denials?: Record<string, DenialRecord>
  /** Launches outside `run exec` that actually ran, oldest first (capped). */
  launches?: LaunchRecord[]
  /** Runs registered through `run exec` or `new-run`. */
  registeredRuns?: number
  /** How many launches the session had when the Stop rule last blocked, so it blocks once per set. */
  flaggedLaunches?: number
  /** `job:<id>:<program>`, `run:<exp>/<run>` or `log:<path>` → unchanged-status poll count. */
  watches?: Record<string, WatchRecord>
}

export type RoutingTriggers = {
  commands?: string[]
  paths?: string[]
  /** Structured argument values: a figure kind, a paper section. */
  kinds?: string[]
  prompt?: string[]
  /** Korean phrases, matched as substrings because particles attach to the noun. */
  ko?: string[]
}

export type RoutingEntry = {
  skill: string
  reference?: string
  hint: string
  /** One line: what the reference covers (reference frontmatter). */
  summary?: string
  /** One line: the moment an agent needs it (reference frontmatter). */
  when?: string
  triggers: RoutingTriggers
}

export type AgentRule = {
  id: string
  when: 'run' | 'read' | 'write' | 'tool'
  match: { command?: string; path?: string; tool?: string; content?: string }
  level: 'shadow' | 'warn' | 'deny'
  message: string
  /** `{command}` and `{path}` stand for the offending command and file. */
  fix: string
  /** A named test only the runtime can run (it needs session state); see handlers/agent-rules.ts. */
  check?: string
}

export type AsterCommandResult = { code: number | null; stdout: string }

export type AgentHookNotice = { kind: string; title: string; body: string }

/** Side effects, injectable so tests run handlers without a real CLI, hook server or clock. */
export type AgentHookServices = {
  runAster(
    args: string[],
    options: { cwd?: string; timeoutMs: number }
  ): Promise<AsterCommandResult>
  notify(notice: AgentHookNotice): Promise<void>
  statFile(path: string): { mtimeMs: number; size: number } | null
  writeFile(path: string, content: string): boolean
  appendLine(path: string, line: string): void
  readTail(path: string, bytes: number): string | null
  /** True when the folder exists and holds at least one entry. */
  hasEntries(path: string): boolean
  /** A whole text file up to `maxBytes`; null when missing, larger or unreadable. */
  readText(path: string, maxBytes: number): string | null
  routing(): readonly RoutingEntry[]
  rules(): readonly AgentRule[]
  /** The reference's text without frontmatter, as bundled with this runtime; null when absent. */
  referenceBody(skill: string, reference: string): string | null
}

export type AgentHookContext = {
  event: AgentHookEvent
  env: Readonly<Record<string, string | undefined>>
  families: ReadonlySet<AgentHookFamily>
  now(): number
  sessionId: string
  /** `agent_id` for a subagent's call, else `main`. */
  scopeId: string
  session: SessionState
  scope: ScopeState
  /** Per-session folder for saved outputs; null when no writable cache exists. */
  sessionDir: string | null
  stateRoot: string | null
  /** What earlier handlers answered for this event. */
  pending: Readonly<HandlerResult>
  services: AgentHookServices
}

export type AgentHookHandler = {
  id: string
  family: AgentHookFamily
  events: readonly AgentHookEvent[]
  run(
    input: HookInput,
    ctx: AgentHookContext
  ): HandlerResult | undefined | Promise<HandlerResult | undefined>
}

export function isAgentHookEvent(value: unknown): value is AgentHookEvent {
  return AGENT_HOOK_EVENTS.some((event) => event === value)
}

export function readString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function readRecord(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined
}
